/// <reference types="node" />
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
  syncPaseoProjectsRpc,
  upsertMilestoneRpc,
  upsertProjectRpc,
  type MoonSettings,
} from "./shared/contracts";
import { createMoonphaseAgentTools, MOONPHASE_TOOL_GUIDANCE } from "./server/agent-tools";
import { errorText, MoonphaseStore } from "./server/store";
import { discoverPaseoProjects } from "./server/sync";

export default function contribute(server: PluginServerContext) {
  const store = new MoonphaseStore();
  const settings = server.registerSettings(moonphaseSettings);
  let currentSettings: MoonSettings = DEFAULT_MOON_SETTINGS;
  let initialAutoSyncDone = false;

  const applySettings = (state: Awaited<ReturnType<typeof settings.read>>) => {
    if (state.status === "ready") {
      currentSettings = state.values;
    }
  };
  const stopSettingsSub = settings.subscribe(applySettings);
  void settings
    .read()
    .then(applySettings)
    .catch((err) => console.warn("[paseo-moonphase] settings read failed:", errorText(err)));

  const agentTools = createMoonphaseAgentTools(store);

  const removeOpenHook = server.addHook("agent.open.before", async ({ request }) => {
    if (request.background || !currentSettings.enableAgentTools) return;
    const caps = (
      request as {
        capabilities?: {
          tools?: boolean;
          appendSystemPrompt?: boolean;
        };
      }
    ).capabilities;
    const allowTools = caps ? caps.tools !== false : true;
    const allowPrompt = caps ? caps.appendSystemPrompt !== false : true;
    if (!allowTools) return;

    const existingTools = request.tools ?? [];
    const nextTools = [...existingTools];
    for (const tool of agentTools) {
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

  const removeTurnHook = server.addHook("agent.turn.after", async ({ agent, outcome }) => {
    if (!currentSettings.autoTrackActivity || agent.background) return;
    if (outcome.kind !== "completed") return;
    store.recordActivityPulse(
      {
        rootPath: agent.cwd,
      },
      "turn",
    );
  });

  server.handle(getMoonphaseStateRpc, async ({ autoSync }, { paseo }) => {
    if ((autoSync ?? currentSettings.autoSyncProjects) && !initialAutoSyncDone) {
      initialAutoSyncDone = true;
      try {
        const discovered = await discoverPaseoProjects(paseo);
        if (discovered.length > 0) {
          store.syncProjects(discovered);
        }
      } catch (err) {
        console.warn("[paseo-moonphase] auto project sync skipped:", errorText(err));
      }
    }
    return store.snapshot();
  });

  server.handle(syncPaseoProjectsRpc, async (_input, { paseo }) => {
    const discovered = await discoverPaseoProjects(paseo);
    initialAutoSyncDone = true;
    return store.syncProjects(discovered);
  });

  server.handle(upsertProjectRpc, (input) => store.upsertProject(input));
  server.handle(deleteProjectRpc, ({ projectId }) => store.deleteProject(projectId));
  server.handle(logProgressRpc, (input) => store.logProgress(input));
  server.handle(deleteProgressEntryRpc, ({ entryId }) => store.deleteProgressEntry(entryId));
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
    removeTurnHook();
    removeWorkspaceHook();
    removeOpenHook();
    stopSettingsSub();
    store.dispose();
  };
}
