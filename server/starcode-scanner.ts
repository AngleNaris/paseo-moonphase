/// <reference types="node" />
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { MoonEntryKind, MoonMilestoneStatus } from "../shared/contracts";

export interface StarcodeScanResult {
  readonly milestones: readonly {
    readonly externalRef: string;
    readonly title: string;
    readonly status: MoonMilestoneStatus;
    readonly completedAt?: string;
  }[];
  readonly entries: readonly {
    readonly dedupeKey: string;
    readonly kind: MoonEntryKind;
    readonly title: string;
    readonly detail?: string;
    readonly evidence?: string;
    readonly occurredAt: string;
  }[];
}

function mapStarcodeTaskStatus(stateRaw: unknown): MoonMilestoneStatus {
  const s = typeof stateRaw === "string" ? stateRaw.trim().toLowerCase() : "";
  if (
    s === "done" ||
    s === "completed" ||
    s === "accepted" ||
    s.includes("已完成") ||
    s.includes("已验收") ||
    s.includes("已交付")
  ) {
    return "done";
  }
  if (
    s === "in_progress" ||
    s === "active" ||
    s === "review" ||
    s.includes("进行中") ||
    s.includes("执行") ||
    s.includes("复审") ||
    s.includes("验证")
  ) {
    return "in_progress";
  }
  return "planned";
}

function safeIso(raw: unknown): string | null {
  if (typeof raw !== "string" || !raw.trim()) return null;
  const ms = Date.parse(raw);
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
}

/**
 * Strictly read-only parser for Starcode v3 local project-progress cache.
 * Never creates or modifies files inside `.starcode/`.
 */
export function scanStarcodeSignals(
  projectId: string,
  rootPath: string,
): StarcodeScanResult | null {
  if (!rootPath) return null;
  const cachePath = join(rootPath, ".starcode", "local", "project-progress", "cache.json");
  if (!existsSync(cachePath)) return null;

  let parsed: unknown;
  try {
    parsed = JSON.parse(readFileSync(cachePath, "utf8"));
  } catch {
    return null;
  }

  if (!parsed || typeof parsed !== "object") return null;
  const rootObj = parsed as {
    projectView?: {
      generatedAt?: unknown;
      tasks?: unknown;
      decisions?: unknown;
      timeline?: unknown;
    };
  };
  const view = rootObj.projectView;
  if (!view || typeof view !== "object") return null;

  const fallbackIso = safeIso(view.generatedAt) ?? new Date().toISOString();
  const milestones: {
    externalRef: string;
    title: string;
    status: MoonMilestoneStatus;
    completedAt?: string;
  }[] = [];
  const entries: {
    dedupeKey: string;
    kind: MoonEntryKind;
    title: string;
    detail?: string;
    evidence?: string;
    occurredAt: string;
  }[] = [];

  if (Array.isArray(view.tasks)) {
    for (const rawTask of view.tasks.slice(0, 80)) {
      if (!rawTask || typeof rawTask !== "object") continue;
      const task = rawTask as {
        id?: unknown;
        title?: unknown;
        state?: unknown;
        updatedAt?: unknown;
      };
      const taskId = typeof task.id === "string" ? task.id.trim() : "";
      const title = typeof task.title === "string" ? task.title.trim() : "";
      if (!taskId || !title) continue;
      const stateStr = typeof task.state === "string" ? task.state : "";
      if (stateStr.includes("已放弃") || stateStr.includes("已替代")) continue;
      const status = mapStarcodeTaskStatus(task.state);
      milestones.push({
        externalRef: `starcode:task:${taskId}`,
        title: title.slice(0, 200),
        status,
        ...(status === "done"
          ? { completedAt: safeIso(task.updatedAt) ?? fallbackIso }
          : {}),
      });
    }
  }

  if (Array.isArray(view.decisions)) {
    for (const rawDec of view.decisions.slice(0, 30)) {
      if (!rawDec || typeof rawDec !== "object") continue;
      const dec = rawDec as {
        title?: unknown;
        statement?: unknown;
        rationale?: unknown;
        source?: unknown;
        time?: unknown;
      };
      const title = typeof dec.title === "string" ? dec.title.trim() : "";
      if (!title) continue;
      const ref = typeof dec.source === "string" && dec.source.trim() ? dec.source.trim() : title;
      const detailParts = [
        typeof dec.statement === "string" ? dec.statement.trim() : "",
        typeof dec.rationale === "string" ? dec.rationale.trim() : "",
      ].filter(Boolean);
      entries.push({
        dedupeKey: `starcode:decision:${projectId}:${ref.slice(0, 120)}`,
        kind: "decision",
        title: `决策：${title}`.slice(0, 240),
        ...(detailParts.length > 0 ? { detail: detailParts.join("\n") } : {}),
        evidence: `Starcode (${ref.slice(0, 80)})`,
        occurredAt: safeIso(dec.time) ?? fallbackIso,
      });
    }
  }

  if (Array.isArray(view.timeline)) {
    for (const rawEv of view.timeline.slice(0, 40)) {
      if (!rawEv || typeof rawEv !== "object") continue;
      const ev = rawEv as { title?: unknown; time?: unknown; source?: unknown };
      const title = typeof ev.title === "string" ? ev.title.trim() : "";
      if (!title) continue;
      const occurredAt = safeIso(ev.time) ?? fallbackIso;
      const ref = typeof ev.source === "string" && ev.source.trim() ? ev.source.trim() : `${safeIso(ev.time) ?? "undated"}:${title}`;
      entries.push({
        dedupeKey: `starcode:timeline:${projectId}:${ref.slice(0, 120)}`,
        kind: "checkpoint",
        title: title.slice(0, 240),
        evidence: "Starcode 演进记录",
        occurredAt,
      });
    }
  }

  return { milestones, entries };
}
