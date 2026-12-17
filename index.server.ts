/// <reference types="node" />
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { PluginServerContext } from "@getpaseo/plugin/server";
import {
  DEFAULT_MOON_SETTINGS,
  deleteMilestoneRpc,
  deleteProgressEntryRpc,
  deleteProjectRpc,
  exportBackupRpc,
  getMoonphaseStateRpc,
  importBackupRpc,
  logProgressRpc,
  moonphaseEventsSubscription,
  moonphaseSettings,
  reviewProposalRpc,
  syncPaseoProjectsRpc,
  syncProjectSignalsRpc,
  updateProgressEntryRpc,
  upsertMilestoneRpc,
  upsertProjectRpc,
  type MoonSettings,
} from "./shared/contracts";
import { createMoonphaseAgentTools, MOONPHASE_TOOL_GUIDANCE } from "./server/agent-tools";
import { MoonphaseScheduler } from "./server/scheduler";
import { syncProjectSignals } from "./server/signal-sync";
import { errorText, MoonphaseStore } from "./server/store";
import { discoverPaseoProjects } from "./server/sync";
import { extractTurnProgressSignal } from "./server/turn-extractor";

function resolveBundledMcpScript(): string | null {
  try {
    const here = dirname(fileURLToPath(import.meta.url));
    const candidate = join(here, "bin", "moonphase-mcp.mjs");
    return existsSync(candidate) ? candidate : null;
  } catch {
    return null;
  }
}

export default function contribute(server: PluginServerContext) {
  const store = new MoonphaseStore();
  store.startExternalWatch();

  const settings = server.registerSettings(moonphaseSettings);
  let currentSettings: MoonSettings = DEFAULT_MOON_SETTINGS;
  let initialAutoSyncDone = false;

  // Tracks recent direct Moonphase tool writes per agent so agent.turn.after never creates duplicate proposals.
  const lastDirectWriteByAgent = new Map<string, number>();

  const scheduler = new MoonphaseScheduler({
    store,
    getSettings: () => currentSettings,
    notifications: server.notifications,
  });

  const applySettings = (state: Awaited<ReturnType<typeof settings.read>>) => {
    if (state.status === "ready") {
      currentSettings = state.values;
      scheduler.configure(currentSettings.signalSyncIntervalMinutes);
    }
  };
  const stopSettingsSub = settings.subscribe(applySettings);
  void settings
    .read()
    .then(applySettings)
    .catch((err) => console.warn("[paseo-moonphase] settings read failed:", errorText(err)));

  const agentTools = createMoonphaseAgentTools({
    store,
    onAgentWrite(agentId) {
      lastDirectWriteByAgent.set(agentId, Date.now());
      if (lastDirectWriteByAgent.size > 256) {
        const oldest = lastDirectWriteByAgent.keys().next().value;
        if (oldest) lastDirectWriteByAgent.delete(oldest);
      }
    },
  });

  const removeOpenHook = server.addHook("agent.open.before", async ({ request }) => {
    if (request.background || !currentSettings.enableAgentTools) return;
    const caps = request.capabilities;
    const allowTools = caps ? caps.tools !== false : true;
    const allowMcp = caps ? caps.mcpServers === true : false;
    const allowPrompt = caps ? caps.appendSystemPrompt !== false : true;
    const disabled = new Set(caps?.disabledTools ?? []);

    if (allowTools) {
      const existingTools = request.tools ?? [];
      const nextTools = [...existingTools];
      for (const tool of agentTools) {
        if (disabled.has(tool.name)) continue;
        if (!nextTools.some((t) => t.name === tool.name)) {
          nextTools.push(tool);
        }
      }
      const existingPrompts = request.appendSystemPrompt ?? [];
      const nextPrompts =
        allowPrompt && !existingPrompts.includes(MOONPHASE_TOOL_GUIDANCE)
          ? [...existingPrompts, MOONPHASE_TOOL_GUIDANCE]
          : existingPrompts;

      return {
        ...request,
        tools: nextTools,
        ...(allowPrompt ? { appendSystemPrompt: nextPrompts } : {}),
      };
    }

    // Fallback for providers that accept MCP servers instead of native plugin tools.
    if (allowMcp) {
      const mcpScript = resolveBundledMcpScript();
      if (!mcpScript) return;
      const existingMcp = request.mcpServers ?? {};
      if ("moonphase" in existingMcp) return;
      const existingPrompts = request.appendSystemPrompt ?? [];
      const nextPrompts =
        allowPrompt && !existingPrompts.includes(MOONPHASE_TOOL_GUIDANCE)
          ? [...existingPrompts, MOONPHASE_TOOL_GUIDANCE]
          : existingPrompts;
      return {
        ...request,
        mcpServers: {
          ...existingMcp,
          moonphase: {
            type: "stdio",
            command: process.execPath,
            args: [mcpScript],
            env: {
              ...(process.env.PASEO_HOME ? { PASEO_HOME: process.env.PASEO_HOME } : {}),
              ...(process.env.PASEO_PLUGIN_ID ? { PASEO_PLUGIN_ID: process.env.PASEO_PLUGIN_ID } : {}),
            },
          },
        },
        ...(allowPrompt ? { appendSystemPrompt: nextPrompts } : {}),
      };
    }
  });

  const removeWorkspaceHook = server.addHook(
    "workspace.create.after",
    async ({ workspace }) => {
      if (!currentSettings.autoTrackActivity) return;
      store.recordActivityPulse(
        {
          paseoProjectId: workspace.projectId,
          rootPath: workspace.cwd,
          name: workspace.name ?? undefined,
        },
        "workspace",
      );
    },
  );

  const removeTurnHook = server.addHook(
    "agent.turn.after",
    async ({ agent, turnId, outcome }, { paseo }) => {
      if (agent.background || outcome.kind !== "completed") return;

      if (currentSettings.autoTrackActivity) {
        store.recordActivityPulse({ rootPath: agent.cwd }, "turn");
      }

      const mode = currentSettings.turnCaptureMode;
      if (mode === "off") return;

      // Skip extraction if this agent just invoked a Moonphase write tool during this turn.
      const lastDirect = lastDirectWriteByAgent.get(agent.id) ?? 0;
      if (Date.now() - lastDirect < 15_000) return;

      const matchedProject = store.findProjectByMatch({ rootPath: agent.cwd });
      if (!matchedProject || matchedProject.archived) return;

      try {
        const tail = await paseo.agents.ref(agent.id).timeline.refetch({
          direction: "tail",
          limit: 1,
          wholeTurns: true,
        });
        const entries = Array.isArray(tail?.entries) ? tail.entries : [];
        const signal = extractTurnProgressSignal(entries, turnId, agent.title);
        if (!signal || signal.alreadyLogged || !signal.title) return;

        const dedupeKey = turnId
          ? `turn:${agent.id}:${turnId}`
          : `turn:${agent.id}:${matchedProject.id}:${signal.title.slice(0, 64)}`;

        if (mode === "auto") {
          store.logProgress({
            projectId: matchedProject.id,
            kind: signal.kind,
            title: signal.title,
            detail: signal.detail,
            progressAfter: signal.suggestedProgress,
            phaseAfter: signal.suggestedPhase,
            source: "turn",
            dedupeKey,
            evidence: signal.evidence,
            agentId: agent.id,
            workspaceId: agent.workspaceId ?? undefined,
          });
        } else {
          store.proposeProgress({
            projectId: matchedProject.id,
            kind: signal.kind,
            title: signal.title,
            detail: signal.detail,
            suggestedProgress: signal.suggestedProgress,
            suggestedPhase: signal.suggestedPhase,
            source: "turn",
            dedupeKey,
            evidence: signal.evidence,
            agentId: agent.id,
            agentTitle: agent.title ?? undefined,
            workspaceId: agent.workspaceId ?? undefined,
          });
        }
      } catch (err) {
        console.warn("[paseo-moonphase] turn signal extraction skipped:", errorText(err));
      }
    },
  );

  server.handle(getMoonphaseStateRpc, async ({ autoSync }, { paseo }) => {
    if ((autoSync ?? currentSettings.autoSyncProjects) && !initialAutoSyncDone) {
      initialAutoSyncDone = true;
      try {
        const discovered = await discoverPaseoProjects(paseo);
        if (discovered.length > 0) {
          store.syncProjects(discovered);
        }
        if (currentSettings.autoSyncGit || currentSettings.autoSyncStarcode) {
          await syncProjectSignals(store, {
            includeGit: currentSettings.autoSyncGit,
            includeStarcode: currentSettings.autoSyncStarcode,
          });
        }
      } catch (err) {
        console.warn("[paseo-moonphase] auto project sync skipped:", errorText(err));
      }
    }
    return store.snapshot();
  });

  server.handle(syncPaseoProjectsRpc, async ({ includeSignals }, { paseo }) => {
    const discovered = await discoverPaseoProjects(paseo);
    initialAutoSyncDone = true;
    const synced = store.syncProjects(discovered);
    let gitEntriesAdded = 0;
    let gitCommitsIndexed = 0;
    let starcodeMilestonesSynced = 0;

    if (includeSignals !== false && (currentSettings.autoSyncGit || currentSettings.autoSyncStarcode)) {
      const sig = await syncProjectSignals(store, {
        includeGit: currentSettings.autoSyncGit,
        includeStarcode: currentSettings.autoSyncStarcode,
      });
      gitEntriesAdded = sig.gitEntriesAdded;
      gitCommitsIndexed = sig.gitCommitsIndexed;
      starcodeMilestonesSynced = sig.starcodeMilestonesSynced;
    }

    return {
      addedCount: synced.addedCount,
      linkedCount: synced.linkedCount,
      totalDiscovered: synced.totalDiscovered,
      gitEntriesAdded,
      gitCommitsIndexed,
      starcodeMilestonesSynced,
      state: store.snapshot(),
    };
  });

  server.handle(syncProjectSignalsRpc, (input) =>
    syncProjectSignals(store, {
      projectId: input.projectId,
      includeGit: input.includeGit ?? currentSettings.autoSyncGit,
      includeStarcode: input.includeStarcode ?? currentSettings.autoSyncStarcode,
      gitDays: input.gitDays,
    }),
  );

  server.handle(upsertProjectRpc, (input) => store.upsertProject(input));
  server.handle(deleteProjectRpc, ({ projectId }) => store.deleteProject(projectId));
  server.handle(logProgressRpc, (input) => store.logProgress(input));
  server.handle(updateProgressEntryRpc, (input) => store.updateProgressEntry(input));
  server.handle(deleteProgressEntryRpc, ({ entryId }) => store.deleteProgressEntry(entryId));
  server.handle(reviewProposalRpc, (input) => store.reviewProposal(input));
  server.handle(upsertMilestoneRpc, (input) => store.upsertMilestone(input));
  server.handle(deleteMilestoneRpc, ({ milestoneId }) => store.deleteMilestone(milestoneId));
  server.handle(exportBackupRpc, ({ horizon }) => store.exportBackup(horizon));
  server.handle(importBackupRpc, ({ json, mode }) => store.importBackup(json, mode));

  server.handle(moonphaseEventsSubscription, (_input, context) => {
    if (context.signal.aborted) return Promise.resolve();
    return new Promise<void>((resolve) => {
      store.subscribe((event) => context.push(event), context.signal, resolve);
    });
  });

  return () => {
    scheduler.stop();
    removeTurnHook();
    removeWorkspaceHook();
    removeOpenHook();
    stopSettingsSub();
    lastDirectWriteByAgent.clear();
    store.dispose();
  };
}
