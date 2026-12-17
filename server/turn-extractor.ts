/// <reference types="node" />
import type { MoonEntryKind, MoonPhase } from "../shared/contracts";
import { parseSlashMoonInput } from "../shared/moonphase";

export interface TurnTimelineRowLike {
  readonly turnId?: string | null;
  readonly item: {
    readonly type: string;
    readonly text?: unknown;
    readonly name?: unknown;
  };
}

export interface ExtractedTurnSignal {
  readonly alreadyLogged: boolean;
  readonly explicitMarker: boolean;
  readonly kind: MoonEntryKind;
  readonly title: string;
  readonly detail?: string;
  readonly suggestedProgress?: number;
  readonly suggestedPhase?: MoonPhase;
  readonly evidence?: string;
}

const MOON_TOOL_WRITE_RE =
  /moonphase_(?:log_progress|upsert_milestone|review_proposal)/i;
const WORK_TOOL_RE =
  /edit|write|patch|apply|bash|shell|exec|command|terminal|create_file|run_command/i;
const EXPLICIT_MARKER_RE = /\[\[moonphase:\s*([^\]]+?)\]\]/i;
const COMPLETION_CUE_RE =
  /已完成|已实现|已修复|已落地|已补齐|已重构|已提交|已通过|已迁移|完成初版|implemented|completed|fixed|shipped|migrated|refactored/i;
const BLOCKER_CUE_RE = /阻塞|卡住|受阻|无法继续|blocked by|blocker/i;
const QUESTION_END_RE = /[?？]\s*$/;

function stripMarkdownPrefix(line: string): string {
  return line
    .replace(/^#{1,6}\s+/, "")
    .replace(/^[-*+]\s+/, "")
    .replace(/^\d+\.\s+/, "")
    .replace(/\*\*(.*?)\*\*/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .trim();
}

export function extractTurnProgressSignal(
  rows: readonly TurnTimelineRowLike[],
  turnId: string | null,
  agentTitle?: string | null,
): ExtractedTurnSignal | null {
  const scoped =
    turnId
      ? rows.filter((r) => !r.turnId || r.turnId === turnId)
      : rows;

  let usedWriteTool = false;
  let alreadyLogged = false;
  const assistantTexts: string[] = [];

  for (const row of scoped) {
    const item = row.item;
    if (item.type === "tool_call" && typeof item.name === "string") {
      if (MOON_TOOL_WRITE_RE.test(item.name)) {
        alreadyLogged = true;
      }
      if (WORK_TOOL_RE.test(item.name)) {
        usedWriteTool = true;
      }
    } else if (item.type === "assistant_message" && typeof item.text === "string") {
      const trimmed = item.text.trim();
      if (trimmed) assistantTexts.push(trimmed);
    }
  }

  if (alreadyLogged) {
    return {
      alreadyLogged: true,
      explicitMarker: false,
      kind: "checkpoint",
      title: "",
    };
  }

  const combined = assistantTexts.join("\n\n").trim();
  if (!combined) return null;

  // 1. Explicit inline directive [[moonphase: 完成权限重构 70% #milestone]]
  const markerMatch = EXPLICIT_MARKER_RE.exec(combined);
  if (markerMatch?.[1]) {
    const parsed = parseSlashMoonInput(markerMatch[1]);
    if (parsed.title) {
      return {
        alreadyLogged: false,
        explicitMarker: true,
        kind: parsed.kind,
        title: parsed.title.slice(0, 200),
        ...(parsed.progress !== undefined ? { suggestedProgress: parsed.progress } : {}),
        ...(parsed.phase ? { suggestedPhase: parsed.phase } : {}),
        evidence: agentTitle ? `来自会话「${agentTitle}」显式标记` : "来自会话显式标记",
      };
    }
  }

  // 2. High-signal completion heuristic (skip pure questions and short chatter)
  const lines = combined
    .split(/\r?\n/)
    .map(stripMarkdownPrefix)
    .filter((l) => l.length >= 12);
  if (lines.length === 0) return null;
  const lastLine = lines[lines.length - 1] ?? "";
  if (QUESTION_END_RE.test(lastLine) && !usedWriteTool) return null;

  const signalLine = lines.find(
    (l) => !QUESTION_END_RE.test(l) && (COMPLETION_CUE_RE.test(l) || BLOCKER_CUE_RE.test(l)),
  );
  if (!signalLine && !usedWriteTool) return null;

  const chosen = (signalLine ?? lines[0]!).slice(0, 140);
  if (chosen.length < 12) return null;

  const kind: MoonEntryKind = BLOCKER_CUE_RE.test(chosen) ? "blocker" : "checkpoint";
  const detail = lines.slice(0, 3).join("\n").slice(0, 400);

  return {
    alreadyLogged: false,
    explicitMarker: false,
    kind,
    title: chosen,
    ...(detail && detail !== chosen ? { detail } : {}),
    evidence: agentTitle
      ? `来自会话「${agentTitle}」完工摘要`
      : usedWriteTool
        ? "来自会话代码变更摘要"
        : "来自会话完工摘要",
  };
}
