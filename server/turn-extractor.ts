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
const EXPLICIT_MARKER_RE = /\[\[moonphase:\s*([^\]]+?)\]\]/i;
const COMPLETION_CUE_RE =
  /已完成|已实现|已修复|已落地|已补齐|已重构|已提交|已通过|已迁移|完成初版|\b(?:implemented|completed|fixed|shipped|migrated|refactored)\b/i;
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
      ? rows.filter((r) => r.turnId === turnId)
      : rows;

  let alreadyLogged = false;
  const assistantTexts: string[] = [];

  for (const row of scoped) {
    const item = row.item;
    if (item.type === "tool_call" && typeof item.name === "string") {
      if (MOON_TOOL_WRITE_RE.test(item.name)) {
        alreadyLogged = true;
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

  const finalMessage = assistantTexts.at(-1);
  if (!finalMessage) return null;

  // 1. Explicit inline directive [[moonphase: 完成权限重构 70% #milestone]]
  const markerMatch = EXPLICIT_MARKER_RE.exec(finalMessage);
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
  const lines = finalMessage
    .split(/\r?\n/)
    .map(stripMarkdownPrefix)
    .filter((l) => l.length >= 12);
  if (lines.length === 0) return null;
  const signalLine = lines.find((line) =>
    !QUESTION_END_RE.test(line) &&
    !/^(?:如果|假如|计划|下一步|稍后|准备|我会|if\b|next\b|i will\b)|尚未|未完成|没有完成|未通过|未修复|无阻塞|没有阻塞|解除阻塞|阻塞已解除|尚不能|是否|\b(?:not|never|yet|would|could|will)\b/i.test(line) &&
    (COMPLETION_CUE_RE.test(line) || BLOCKER_CUE_RE.test(line)),
  );
  if (!signalLine) return null;
  const chosen = signalLine.slice(0, 140);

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
      : "来自会话完工摘要",
  };
}
