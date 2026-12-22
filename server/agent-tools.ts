/// <reference types="node" />
import { defineAgentTool, type AgentToolDefinition } from "@getpaseo/plugin/server";
import { z } from "zod";
import {
  DateKeySchema,
  MoonEntryKindSchema,
  MoonMilestoneStatusSchema,
  MoonPhaseSchema,
  MoonProgressModeSchema,
} from "../shared/contracts";
import { normalizePathKey, MOON_PHASE_META, computeDaysSinceLastProgress, toDateKey } from "../shared/moonphase";
import { syncProjectSignals } from "./signal-sync";
import { planTargetError } from "../shared/project-routing.mjs";
import type { MoonphaseStore } from "./store";

export const MOONPHASE_TOOL_GUIDANCE = [
  "Moonphase tracks long-horizon project progress across weeks and months.",
  "- Before multi-step planning, call moonphase_get_progress to check current phase, milestones, and blockers.",
  "- Only tracked projects appear in the overview and collect automatic updates. To choose one, use moonphase_get_progress(includeCandidates=true), then moonphase_upsert_project(name, projectId, tracked=true or false). Respect prior opt-outs. Logging alone never changes tracking.",
  "- After completing a concrete deliverable, milestone, fix, or phase transition, call moonphase_log_progress (with a stable dedupeKey such as task/commit ID) or moonphase_upsert_milestone so long-term progress stays accurate.",
  "- Describe the result in plain language in the user’s language. Only give a percentage when supported by explicit goals. Never ask the user to review or enter tracking data.",
  "- Cross-project coordinators (such as Stargaze Bot) must pass projectId, projectName, or rootPath explicitly when updating a project outside their own workspace.",
  "- A nested project owns its workspace even inside another Git repository. Use the deepest matching root. Keep child work out of parent summaries and milestones.",
].join("\n");

export interface AgentToolFactoryOptions {
  readonly store: MoonphaseStore;
  readonly onAgentWrite?: (agentId: string) => void;
}

export function createMoonphaseAgentTools(
  options: MoonphaseStore | AgentToolFactoryOptions,
): readonly AgentToolDefinition[] {
  const store = "store" in options ? options.store : options;
  const onAgentWrite = "store" in options ? options.onAgentWrite : undefined;

  const getProgressTool = defineAgentTool({
    name: "moonphase_get_progress",
    title: "Read Moonphase Project Progress",
    description:
      "Read long-term project phases, completion percentages, milestones, blockers, recent entries, and pending proposals tracked in Moonphase. Pass projectId/projectName/rootPath or omit to inspect the current workspace project or all active projects.",
    input: z.object({
      projectId: z.string().max(120).optional().describe("Exact Moonphase project ID."),
      projectName: z.string().max(160).optional().describe("Project name filter."),
      rootPath: z.string().max(500).optional().describe("Project root directory path."),
      includeAll: z
        .boolean()
        .optional()
        .describe("Set true to return a compact summary of all tracked projects."),
      includeCandidates: z.boolean().optional().describe("List available projects with IDs, paths and tracking choices."),
      includeProposals: z
        .boolean()
        .optional()
        .describe("Include pending auto-captured progress proposals (default true)."),
    }),
    execute(args, { agent }) {
      const snap = store.snapshot();
      const available = snap.projects.filter(p => !p.archived);
      if (args.includeCandidates) {
        return { text: available.map(p =>
          `[${p.tracked ? "tracked" : "untracked"}] ${p.name} (${p.id}) ${p.rootPath ?? ""}`
        ).join("\n") || "No available projects." };
      }
      const active = available.filter(p => p.tracked);
      const showProposals = args.includeProposals !== false;
      const pendingProposals = snap.proposals.filter((p) => p.status === "pending");

      const matched = args.includeAll
        ? null
        : store.findProjectByMatch({
            projectId: args.projectId ?? args.projectName,
            name: args.projectName,
            rootPath: args.rootPath ?? (args.projectId || args.projectName ? undefined : agent.cwd),
          });

      if (matched) {
        const milestones = snap.milestones
          .filter((m) => m.projectId === matched.id)
          .sort((a, b) => a.order - b.order);
        const recentEntries = snap.entries
          .filter((e) => e.projectId === matched.id)
          .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt))
          .slice(0, 10);
        const projectProposals = pendingProposals.filter((p) => p.projectId === matched.id);
        const lines = [
          `Project: ${matched.name} (${matched.id})`,
          `Tracking: ${matched.archived ? "archived" : matched.tracked ? "on" : "off"}`,
          `Phase: ${MOON_PHASE_META[matched.phase].zhLabel} | Progress: ${matched.progress}% (${matched.progressMode})`,
          `Days since last progress: ${computeDaysSinceLastProgress(matched)}`,
          matched.rootPath ? `Root: ${matched.rootPath}` : "",
          matched.targetDate ? `Target date: ${matched.targetDate}` : "",
          matched.summary ? `Summary: ${matched.summary}` : "",
          milestones.length > 0
            ? `Milestones:\n${milestones
                .map(
                  (m) =>
                    `- [${m.status === "done" ? "x" : m.status === "in_progress" ? "~" : " "}] ${m.title} (${m.id})${m.targetDate ? ` [target ${m.targetDate}]` : ""}`,
                )
                .join("\n")}`
            : "Milestones: none",
          recentEntries.length > 0
            ? `Recent entries:\n${recentEntries
                .map(
                  (e) =>
                    `- ${toDateKey(e.occurredAt)} [${e.kind}/${e.source}] ${e.title}${e.progressAfter !== undefined ? ` (${e.progressAfter}%)` : ""}`,
                )
                .join("\n")}`
            : "Recent entries: none",
          showProposals && projectProposals.length > 0
            ? `Pending proposals (${projectProposals.length}):\n${projectProposals
                .map(
                  (p) =>
                    `- (${p.id}) [${p.kind}/${p.source}] ${p.title}${p.suggestedProgress !== undefined ? ` (~${p.suggestedProgress}%)` : ""}`,
                )
                .join("\n")}`
            : "",
        ].filter(Boolean);
        return { text: lines.join("\n") };
      }

      if (active.length === 0) {
        return { text: "No tracked projects in Moonphase yet." };
      }

      const lines = active.map((p) => {
        const ms = snap.milestones.filter((m) => m.projectId === p.id);
        const done = ms.filter((m) => m.status === "done").length;
        const propCount = pendingProposals.filter((pr) => pr.projectId === p.id).length;
        return `- ${p.name} (${p.id}): ${MOON_PHASE_META[p.phase].zhShort} ${p.progress}% | milestones ${done}/${ms.length} | last pushed ${computeDaysSinceLastProgress(p)}d ago${propCount > 0 ? ` | ${propCount} pending proposals` : ""}`;
      });
      return { text: `Moonphase active projects (${active.length}):\n${lines.join("\n")}` };
    },
  });

  const logProgressTool = defineAgentTool({
    name: "moonphase_log_progress",
    title: "Log Moonphase Progress Checkpoint",
    description:
      "Record a persistent, idempotent progress checkpoint, milestone note, blocker, or decision into Moonphase. Pass projectId, projectName, paseoProjectId, or rootPath to target any project (defaults to current agent cwd).",
    input: z.object({
      title: z.string().min(1).max(240).describe("Concise one-line progress summary."),
      detail: z.string().max(2000).optional().describe("Optional context, verification notes, or next steps."),
      kind: MoonEntryKindSchema.optional().describe("checkpoint | milestone | phase_change | blocker | decision"),
      progressAfter: z
        .number()
        .int()
        .min(0)
        .max(100)
        .optional()
        .describe("Optional updated project completion percentage (0-100)."),
      phaseAfter: MoonPhaseSchema.optional().describe("Optional updated moon phase."),
      projectId: z.string().max(120).optional().describe("Exact Moonphase project ID."),
      paseoProjectId: z.string().max(160).optional().describe("Paseo project ID."),
      projectName: z.string().max(160).optional().describe("Target project name (for cross-project logging)."),
      rootPath: z.string().max(500).optional().describe("Target project directory path."),
      dedupeKey: z
        .string()
        .max(240)
        .optional()
        .describe("Optional stable idempotency key (e.g. task/commit/PR ref) to prevent duplicate entries."),
      evidence: z.string().max(400).optional().describe("Optional concise source evidence (e.g. commit hash or test result)."),
      occurredAt: z.string().optional().describe("Optional ISO timestamp or YYYY-MM-DD for historical backfill."),
    }),
    execute(args, { agent }) {
      const explicitTarget = Boolean(args.projectId || args.paseoProjectId || args.projectName || args.rootPath);
      const result = store.logProgress({
        workspacePath: agent.cwd,
        projectId: args.projectId,
        paseoProjectId: args.paseoProjectId,
        projectName: args.projectName,
        rootPath: args.rootPath ?? (explicitTarget ? undefined : agent.cwd),
        title: args.title,
        detail: args.detail,
        kind: args.kind,
        progressAfter: args.progressAfter,
        phaseAfter: args.phaseAfter,
        dedupeKey: args.dedupeKey,
        evidence: args.evidence,
        occurredAt: args.occurredAt,
        source: "agent",
        agentId: agent.id,
        workspaceId: agent.workspaceId ?? undefined,
      });
      onAgentWrite?.(agent.id);
      if (result.deduplicated) {
        return {
          text: `Already recorded in Moonphase (${result.project.name}): "${result.entry.title}" (deduplicated).`,
        };
      }
      return {
        text: `Logged to Moonphase (${result.project.name}): "${result.entry.title}" — ${MOON_PHASE_META[result.project.phase].zhShort} ${result.project.progress}%.`,
      };
    },
  });

  const upsertMilestoneTool = defineAgentTool({
    name: "moonphase_upsert_milestone",
    title: "Create or Update Moonphase Milestone",
    description:
      "Create, update, or complete a project milestone in Moonphase. When marked done, automatically updates milestone-driven project progress and logs a milestone timeline entry.",
    input: z.object({
      projectId: z.string().max(120).optional().describe("Exact Moonphase project ID."),
      projectName: z.string().max(160).optional().describe("Target project name."),
      rootPath: z.string().max(500).optional().describe("Target project directory path."),
      milestoneId: z.string().max(120).optional().describe("Existing milestone ID to update."),
      externalRef: z.string().max(200).optional().describe("Optional external ref key for idempotent upsert."),
      title: z.string().min(1).max(200).describe("Milestone title."),
      status: MoonMilestoneStatusSchema.optional().describe("planned | in_progress | done"),
      targetDate: DateKeySchema.optional().describe("Optional target date YYYY-MM-DD."),
    }),
    execute(args, { agent }) {
      const explicitTarget = Boolean(args.projectId || args.projectName || args.rootPath);
      const project = store.findProjectByMatch({
        workspacePath: agent.cwd,
        projectId: args.projectId,
        name: args.projectName,
        rootPath: args.rootPath ?? (explicitTarget ? undefined : agent.cwd),
      });
      if (!project) {
        return {
          text: "Target project not found in Moonphase. Create it first with moonphase_upsert_project or pass a matching projectName/projectId.",
          isError: true,
        };
      }
      const snap = store.snapshot();
      const conflict = planTargetError(snap.projects, project, agent.cwd, args.rootPath, args.title);
      if (conflict) return { isError: true, text: conflict };
      const existingByTitle =
        !args.milestoneId && !args.externalRef
          ? snap.milestones.find(
                (m) =>
                  m.projectId === project.id &&
                  m.title.trim().toLowerCase() === args.title.trim().toLowerCase(),
              )
          : undefined;
      const res = store.upsertMilestone({
        id: args.milestoneId ?? existingByTitle?.id,
        projectId: project.id,
        title: args.title,
        status: args.status,
        targetDate: args.targetDate,
        externalRef: args.externalRef,
      });
      onAgentWrite?.(agent.id);
      return {
        text: `Milestone updated (${res.project.name}): [${res.milestone.status}] ${res.milestone.title} — project now at ${res.project.progress}%.`,
      };
    },
  });

  const upsertProjectTool = defineAgentTool({
    name: "moonphase_upsert_project",
    title: "Create or Update Moonphase Project",
    description:
      "Create or update a project. Set tracked explicitly to start or stop automatic tracking. New projects default to untracked.",
    input: z.object({
      projectId: z.string().max(120).optional().describe("Existing Moonphase project ID to update."),
      name: z.string().min(1).max(160).describe("Project display name."),
      summary: z.string().max(400).optional().describe("Concise long-term goal or summary."),
      phase: MoonPhaseSchema.optional(),
      progress: z.number().int().min(0).max(100).optional(),
      progressMode: MoonProgressModeSchema.optional(),
      targetDate: DateKeySchema.optional(),
      rootPath: z.string().max(500).optional(),
      tracked: z.boolean().optional().describe("Start or stop tracking without deleting history. Use the exact project ID for existing projects."),
      archived: z.boolean().optional(),
    }),
    execute(args, { agent }) {
      const root = normalizePathKey(args.rootPath);
      const projects = store.snapshot().projects;
      const matches = projects.filter(p => args.projectId ? p.id === args.projectId
        : root ? normalizePathKey(p.rootPath) === root
        : p.name.trim().toLowerCase() === args.name.trim().toLowerCase());
      if (matches.length > 1 || (args.projectId && !matches.length)) {
        return { isError: true, text: "Specify a unique existing project ID from includeCandidates." };
      }
      const existing = matches[0];
      const conflict = existing && planTargetError(projects, existing, agent.cwd, args.rootPath, args.summary);
      if (conflict) return { isError: true, text: conflict };
      if (args.tracked === true && (args.archived ?? existing?.archived)) {
        return { isError: true, text: "Unarchive this project before tracking it." };
      }
      const res = store.upsertProject({
        id: args.projectId ?? existing?.id,
        name: args.name,
        summary: args.summary,
        phase: args.phase,
        progress: args.progress,
        progressMode: args.progressMode,
        targetDate: args.targetDate,
        rootPath: args.rootPath ?? existing?.rootPath,
        tracked: args.tracked,
        archived: args.archived,
      });
      onAgentWrite?.(agent.id);
      return {
        text: `Saved Moonphase project ${res.project.name} (${res.project.id}), tracking ${res.project.tracked && !res.project.archived ? 'on' : 'off'}: ${MOON_PHASE_META[res.project.phase].zhLabel} ${res.project.progress}%.`,
      };
    },
  });

  const syncSignalsTool = defineAgentTool({
    name: "moonphase_sync_signals",
    title: "Sync Git & Starcode Project Signals",
    description:
      "Scan local Git commit/tag history and read-only Starcode ledgers for tracked Moonphase projects to refresh activity pulses, milestones, and progress timelines idempotently.",
    input: z.object({
      projectId: z.string().max(120).optional().describe("Optional single project ID; omit to scan all tracked projects."),
      projectName: z.string().max(160).optional().describe("Optional project name filter."),
      includeGit: z.boolean().optional(),
      includeStarcode: z.boolean().optional(),
      gitDays: z.number().int().min(7).max(365).optional(),
    }),
    async execute(args) {
      const matched =
        args.projectId || args.projectName
          ? store.findProjectByMatch({ projectId: args.projectId, name: args.projectName })
          : undefined;
      if ((args.projectId || args.projectName) && !matched) {
        return { isError: true, text: "Project not found." };
      }
      const res = await syncProjectSignals(store, {
        projectId: matched?.id ?? args.projectId,
        includeGit: args.includeGit,
        includeStarcode: args.includeStarcode,
        gitDays: args.gitDays,
      });
      return {
        text: `Signal sync complete across ${res.projectsScanned} project(s): ${res.gitCommitsIndexed} Git commits indexed, ${res.gitEntriesAdded} Git entries added, ${res.starcodeMilestonesSynced} Starcode milestones synced, ${res.starcodeEntriesAdded} Starcode entries added.`,
      };
    },
  });

  const reviewProposalTool = defineAgentTool({
    name: "moonphase_review_proposal",
    title: "Accept or Dismiss Pending Moonphase Proposal",
    description:
      "Accept (with optional edits) or dismiss a pending auto-captured progress proposal in Moonphase.",
    input: z.object({
      proposalId: z.string().min(1).max(120).describe("Pending proposal ID from moonphase_get_progress."),
      action: z.enum(["accept", "dismiss"]),
      title: z.string().min(1).max(240).optional(),
      detail: z.string().max(2000).optional(),
      kind: MoonEntryKindSchema.optional(),
      progressAfter: z.number().int().min(0).max(100).optional(),
      phaseAfter: MoonPhaseSchema.optional(),
    }),
    execute(args, { agent }) {
      const res = store.reviewProposal(args);
      onAgentWrite?.(agent.id);
      if (args.action === "dismiss") {
        return { text: `Dismissed Moonphase proposal ${res.proposal.id}.` };
      }
      return {
        text: `Accepted Moonphase proposal into ${res.project?.name ?? "project"}: "${res.entry?.title ?? res.proposal.title}" (${res.project?.progress ?? 0}%).`,
      };
    },
  });

  return [
    getProgressTool,
    logProgressTool,
    upsertMilestoneTool,
    upsertProjectTool,
    syncSignalsTool,
    reviewProposalTool,
  ];
}
