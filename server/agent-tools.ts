/// <reference types="node" />
import { defineAgentTool, type AgentToolDefinition } from "@getpaseo/plugin/server";
import { z } from "zod";
import { MoonEntryKindSchema, MoonPhaseSchema } from "../shared/contracts";
import { MOON_PHASE_META, computeDaysSinceLastProgress, toDateKey } from "../shared/moonphase";
import type { MoonphaseStore } from "./store";

export const MOONPHASE_TOOL_GUIDANCE =
  "When working on multi-step project tasks, you may use moonphase_get_progress to read the project's long-term phase, milestones, and recent checkpoints, and moonphase_log_progress to record a concrete milestone or progress checkpoint when finishing a meaningful slice of work.";

export function createMoonphaseAgentTools(store: MoonphaseStore): readonly AgentToolDefinition[] {
  const getProgressTool = defineAgentTool({
    name: "moonphase_get_progress",
    title: "Read Moonphase Project Progress",
    description:
      "Read long-term project phases, completion percentages, milestones, and recent progress entries tracked in Moonphase. Pass projectName or omit it to inspect the current workspace project or all active projects.",
    input: z.object({
      projectName: z
        .string()
        .max(160)
        .optional()
        .describe("Optional project name or ID filter. Omit to match current workspace or list active projects."),
      includeAll: z
        .boolean()
        .optional()
        .describe("Set true to return a compact summary of all non-archived projects."),
    }),
    execute(args, { agent }) {
      const snap = store.snapshot();
      const active = snap.projects.filter((p) => !p.archived);
      const matched =
        args.includeAll
          ? null
          : store.findProjectByMatch({
              projectId: args.projectName,
              name: args.projectName,
              rootPath: args.projectName ? undefined : agent.cwd,
            });

      if (matched) {
        const milestones = snap.milestones
          .filter((m) => m.projectId === matched.id)
          .sort((a, b) => a.order - b.order);
        const recentEntries = snap.entries
          .filter((e) => e.projectId === matched.id)
          .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt))
          .slice(0, 8);
        const lines = [
          `Project: ${matched.name} (${matched.id})`,
          `Phase: ${MOON_PHASE_META[matched.phase].zhLabel} | Progress: ${matched.progress}%`,
          `Days since last progress: ${computeDaysSinceLastProgress(matched)}`,
          matched.summary ? `Summary: ${matched.summary}` : "",
          milestones.length > 0
            ? `Milestones:\n${milestones
                .map((m) => `- [${m.status === "done" ? "x" : m.status === "in_progress" ? "~" : " "}] ${m.title}${m.targetDate ? ` (target ${m.targetDate})` : ""}`)
                .join("\n")}`
            : "Milestones: none",
          recentEntries.length > 0
            ? `Recent entries:\n${recentEntries
                .map((e) => `- ${toDateKey(e.occurredAt)} [${e.kind}] ${e.title}${e.progressAfter !== undefined ? ` (${e.progressAfter}%)` : ""}`)
                .join("\n")}`
            : "Recent entries: none",
        ].filter(Boolean);
        return { text: lines.join("\n") };
      }

      if (active.length === 0) {
        return { text: "No tracked projects in Moonphase yet." };
      }

      const lines = active.map((p) => {
        const ms = snap.milestones.filter((m) => m.projectId === p.id);
        const done = ms.filter((m) => m.status === "done").length;
        return `- ${p.name}: ${MOON_PHASE_META[p.phase].zhShort} ${p.progress}% (milestones ${done}/${ms.length}, last pushed ${computeDaysSinceLastProgress(p)}d ago)`;
      });
      return { text: `Moonphase active projects (${active.length}):\n${lines.join("\n")}` };
    },
  });

  const logProgressTool = defineAgentTool({
    name: "moonphase_log_progress",
    title: "Log Moonphase Progress Checkpoint",
    description:
      "Record a persistent progress checkpoint, milestone note, blocker, or decision into Moonphase for the current workspace project (or a named project).",
    input: z.object({
      title: z.string().min(1).max(240).describe("Concise one-line progress summary."),
      detail: z.string().max(2000).optional().describe("Optional context or verification note."),
      kind: MoonEntryKindSchema.optional().describe("checkpoint | milestone | phase_change | blocker | decision"),
      progressAfter: z.number().int().min(0).max(100).optional().describe("Optional updated project completion percentage (0-100)."),
      phaseAfter: MoonPhaseSchema.optional().describe("Optional updated moon phase."),
      projectName: z.string().max(160).optional().describe("Optional target project name; defaults to current workspace."),
    }),
    execute(args, { agent }) {
      const result = store.logProgress({
        projectName: args.projectName,
        rootPath: args.projectName ? undefined : agent.cwd,
        title: args.title,
        detail: args.detail,
        kind: args.kind,
        progressAfter: args.progressAfter,
        phaseAfter: args.phaseAfter,
        source: "agent",
        workspaceId: agent.workspaceId ?? undefined,
      });
      return {
        text: `Logged to Moonphase (${result.project.name}): "${result.entry.title}" — ${MOON_PHASE_META[result.project.phase].zhShort} ${result.project.progress}%.`,
      };
    },
  });

  return [getProgressTool, logProgressTool];
}
