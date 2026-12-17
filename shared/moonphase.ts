export const MOON_PHASES = [
  "new_moon",
  "waxing_crescent",
  "first_quarter",
  "waxing_gibbous",
  "full_moon",
  "waning",
] as const;

export type MoonPhase = (typeof MOON_PHASES)[number];

export const MOON_PROGRESS_MODES = ["milestones", "manual"] as const;
export type MoonProgressMode = (typeof MOON_PROGRESS_MODES)[number];

export const MOON_MILESTONE_STATUSES = ["planned", "in_progress", "done"] as const;
export type MoonMilestoneStatus = (typeof MOON_MILESTONE_STATUSES)[number];

export const MOON_ENTRY_KINDS = [
  "checkpoint",
  "milestone",
  "phase_change",
  "blocker",
  "decision",
] as const;
export type MoonEntryKind = (typeof MOON_ENTRY_KINDS)[number];

export const MOON_ENTRY_SOURCES = [
  "manual",
  "slash",
  "agent",
  "git",
  "starcode",
  "turn",
  "system",
] as const;
export type MoonEntrySource = (typeof MOON_ENTRY_SOURCES)[number];

export const MOON_PROPOSAL_STATUSES = ["pending", "accepted", "dismissed"] as const;
export type MoonProposalStatus = (typeof MOON_PROPOSAL_STATUSES)[number];

export const MOON_TURN_CAPTURE_MODES = ["off", "propose", "auto"] as const;
export type MoonTurnCaptureMode = (typeof MOON_TURN_CAPTURE_MODES)[number];

export const MOON_HORIZONS = ["30d", "90d", "180d", "all"] as const;
export type MoonHorizon = (typeof MOON_HORIZONS)[number];

export interface MoonPhaseMeta {
  readonly id: MoonPhase;
  readonly zhShort: string;
  readonly zhLabel: string;
  readonly enShort: string;
  readonly enLabel: string;
  readonly defaultProgress: number;
  readonly order: number;
}

export const MOON_PHASE_META: Readonly<Record<MoonPhase, MoonPhaseMeta>> = {
  new_moon: {
    id: "new_moon",
    zhShort: "新月",
    zhLabel: "新月 · 立项",
    enShort: "New",
    enLabel: "New Moon · Kickoff",
    defaultProgress: 10,
    order: 0,
  },
  waxing_crescent: {
    id: "waxing_crescent",
    zhShort: "娥眉",
    zhLabel: "娥眉 · 搭建",
    enShort: "Crescent",
    enLabel: "Waxing Crescent · Setup",
    defaultProgress: 30,
    order: 1,
  },
  first_quarter: {
    id: "first_quarter",
    zhShort: "上弦",
    zhLabel: "上弦 · 推进",
    enShort: "Quarter",
    enLabel: "First Quarter · Building",
    defaultProgress: 55,
    order: 2,
  },
  waxing_gibbous: {
    id: "waxing_gibbous",
    zhShort: "盈凸",
    zhLabel: "盈凸 · 收口",
    enShort: "Gibbous",
    enLabel: "Waxing Gibbous · Polishing",
    defaultProgress: 85,
    order: 3,
  },
  full_moon: {
    id: "full_moon",
    zhShort: "满月",
    zhLabel: "满月 · 交付",
    enShort: "Full",
    enLabel: "Full Moon · Shipped",
    defaultProgress: 100,
    order: 4,
  },
  waning: {
    id: "waning",
    zhShort: "休眠",
    zhLabel: "休眠 · 搁置",
    enShort: "Resting",
    enLabel: "Resting · Paused",
    defaultProgress: 0,
    order: 5,
  },
};

export const HORIZON_DAYS: Readonly<Record<MoonHorizon, number | null>> = {
  "30d": 30,
  "90d": 90,
  "180d": 180,
  all: null,
};

export const DAY_MS = 86_400_000;

export function clampProgress(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, Math.round(value)));
}

export function suggestPhaseForProgress(
  progress: number,
  currentPhase?: MoonPhase,
): MoonPhase {
  if (currentPhase === "waning") return "waning";
  const pct = clampProgress(progress);
  if (pct >= 100) return "full_moon";
  if (pct >= 71) return "waxing_gibbous";
  if (pct >= 41) return "first_quarter";
  if (pct >= 16) return "waxing_crescent";
  return "new_moon";
}

export function toDateKey(input: string | number | Date): string {
  if (typeof input === "string" && /^\d{4}-\d{2}-\d{2}$/.test(input.trim())) {
    return input.trim();
  }
  const date = input instanceof Date ? input : new Date(input);
  if (!Number.isFinite(date.getTime())) {
    const fallback = new Date();
    return toDateKey(fallback);
  }
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function dateKeyToUtcMs(dateKey: string): number {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey);
  if (!match) return Date.parse(dateKey);
  return Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
}

export function addUtcDays(dateKey: string, deltaDays: number): string {
  const ms = dateKeyToUtcMs(dateKey);
  return toDateKey(ms + deltaDays * DAY_MS);
}

export function parseIsoMs(iso: string | null | undefined): number | null {
  if (!iso) return null;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : null;
}

export function computeDaysSince(
  iso: string | null | undefined,
  nowMs: number = Date.now(),
): number | null {
  const ms = parseIsoMs(iso);
  if (ms === null) return null;
  return Math.max(0, Math.floor((nowMs - ms) / DAY_MS));
}

export interface StagnancyProjectLike {
  readonly phase: MoonPhase;
  readonly archived: boolean;
  readonly lastProgressAt: string | null;
  readonly createdAt: string;
}

export function computeDaysSinceLastProgress(
  project: StagnancyProjectLike,
  nowMs: number = Date.now(),
): number {
  return computeDaysSince(project.lastProgressAt ?? project.createdAt, nowMs) ?? 0;
}

export function isProjectStagnant(
  project: StagnancyProjectLike,
  stagnantDays: number,
  nowMs: number = Date.now(),
): boolean {
  if (project.archived || project.phase === "full_moon" || project.phase === "waning") {
    return false;
  }
  if (stagnantDays <= 0) return false;
  return computeDaysSinceLastProgress(project, nowMs) >= stagnantDays;
}

export interface ParsedSlashMoon {
  readonly title: string;
  readonly progress?: number;
  readonly kind: MoonEntryKind;
  readonly phase?: MoonPhase;
}

const SLASH_PHASE_TAGS: Readonly<Record<string, MoonPhase>> = {
  "#new": "new_moon",
  "#kickoff": "new_moon",
  "#新月": "new_moon",
  "#crescent": "waxing_crescent",
  "#setup": "waxing_crescent",
  "#娥眉": "waxing_crescent",
  "#quarter": "first_quarter",
  "#building": "first_quarter",
  "#上弦": "first_quarter",
  "#gibbous": "waxing_gibbous",
  "#polish": "waxing_gibbous",
  "#盈凸": "waxing_gibbous",
  "#full": "full_moon",
  "#shipped": "full_moon",
  "#满月": "full_moon",
  "#pause": "waning",
  "#waning": "waning",
  "#休眠": "waning",
};

const SLASH_KIND_TAGS: Readonly<Record<string, MoonEntryKind>> = {
  "#milestone": "milestone",
  "#里程碑": "milestone",
  "#blocker": "blocker",
  "#block": "blocker",
  "#阻碍": "blocker",
  "#decision": "decision",
  "#决策": "decision",
  "#phase": "phase_change",
  "#月相": "phase_change",
};

export function parseSlashMoonInput(raw: string): ParsedSlashMoon {
  const tokens = raw.trim().split(/\s+/).filter(Boolean);
  let progress: number | undefined;
  let kind: MoonEntryKind = "checkpoint";
  let phase: MoonPhase | undefined;
  const kept: string[] = [];

  for (const token of tokens) {
    const lower = token.toLowerCase();
    const pctMatch = /^(\d{1,3})%$/.exec(token);
    if (pctMatch && progress === undefined) {
      const value = Number(pctMatch[1]);
      if (value >= 0 && value <= 100) {
        progress = value;
        continue;
      }
    }
    const mappedKind = SLASH_KIND_TAGS[lower] ?? SLASH_KIND_TAGS[token];
    if (mappedKind) {
      kind = mappedKind;
      continue;
    }
    const mappedPhase = SLASH_PHASE_TAGS[lower] ?? SLASH_PHASE_TAGS[token];
    if (mappedPhase) {
      phase = mappedPhase;
      continue;
    }
    kept.push(token);
  }

  return {
    title: kept.join(" ").trim(),
    ...(progress !== undefined ? { progress } : {}),
    kind,
    ...(phase !== undefined ? { phase } : {}),
  };
}

export function normalizePathKey(rawPath: string | null | undefined): string {
  if (!rawPath) return "";
  return rawPath.trim().replace(/[\\/]+/g, "/").replace(/\/+$/, "").toLowerCase();
}

export interface HeatmapEntryLike {
  readonly projectId: string;
  readonly kind: MoonEntryKind;
  readonly occurredAt: string;
}

export interface HeatmapPulseLike {
  readonly projectId: string;
  readonly date: string;
  readonly turns: number;
  readonly workspacesCreated: number;
  readonly commits?: number;
}

export interface ActivityBucket {
  readonly id: string;
  readonly startDate: string;
  readonly endDate: string;
  readonly label: string;
  readonly entries: number;
  readonly milestones: number;
  readonly pulses: number;
  readonly score: number;
  readonly level: 0 | 1 | 2 | 3 | 4;
}

export interface ActivityHeatmapResult {
  readonly unit: "day" | "week" | "month";
  readonly buckets: readonly ActivityBucket[];
  readonly totalEntries: number;
  readonly totalMilestones: number;
  readonly totalPulses: number;
  readonly activeBuckets: number;
}

function scoreToLevel(score: number, maxScore: number): 0 | 1 | 2 | 3 | 4 {
  if (score <= 0 || maxScore <= 0) return 0;
  const ratio = score / maxScore;
  if (ratio >= 0.78) return 4;
  if (ratio >= 0.5) return 3;
  if (ratio >= 0.25) return 2;
  return 1;
}

function formatShortDate(dateKey: string): string {
  const parts = dateKey.split("-");
  if (parts.length !== 3) return dateKey;
  return `${Number(parts[1])}/${Number(parts[2])}`;
}

function formatYearMonth(dateKey: string): string {
  const parts = dateKey.split("-");
  if (parts.length < 2) return dateKey;
  return `${parts[0]}-${parts[1]}`;
}

export function computeActivityHeatmap(
  entries: readonly HeatmapEntryLike[],
  pulses: readonly HeatmapPulseLike[],
  horizon: MoonHorizon,
  nowMs: number = Date.now(),
  projectId?: string | null,
): ActivityHeatmapResult {
  const todayKey = toDateKey(nowMs);
  const filteredEntries = projectId
    ? entries.filter((e) => e.projectId === projectId)
    : entries;
  const filteredPulses = projectId
    ? pulses.filter((p) => p.projectId === projectId)
    : pulses;

  interface MutableBucket {
    id: string;
    startDate: string;
    endDate: string;
    label: string;
    entries: number;
    milestones: number;
    pulses: number;
  }

  let unit: "day" | "week" | "month" = "week";
  const buckets: MutableBucket[] = [];

  if (horizon === "30d") {
    unit = "day";
    for (let i = 29; i >= 0; i--) {
      const date = addUtcDays(todayKey, -i);
      buckets.push({
        id: date,
        startDate: date,
        endDate: date,
        label: formatShortDate(date),
        entries: 0,
        milestones: 0,
        pulses: 0,
      });
    }
  } else if (horizon === "90d" || horizon === "180d") {
    unit = "week";
    const weeks = horizon === "90d" ? 13 : 26;
    const totalDays = weeks * 7;
    const startKey = addUtcDays(todayKey, -(totalDays - 1));
    for (let w = 0; w < weeks; w++) {
      const ws = addUtcDays(startKey, w * 7);
      const we = addUtcDays(ws, 6);
      buckets.push({
        id: ws,
        startDate: ws,
        endDate: we > todayKey ? todayKey : we,
        label: formatShortDate(ws),
        entries: 0,
        milestones: 0,
        pulses: 0,
      });
    }
  } else {
    unit = "month";
    const nowDate = new Date(nowMs);
    const endYear = nowDate.getUTCFullYear();
    const endMonth = nowDate.getUTCMonth();
    let earliestMs = Date.UTC(endYear, endMonth - 11, 1);
    for (const e of filteredEntries) {
      const ms = parseIsoMs(e.occurredAt);
      if (ms !== null && ms < earliestMs) earliestMs = ms;
    }
    for (const p of filteredPulses) {
      const ms = dateKeyToUtcMs(p.date);
      if (Number.isFinite(ms) && ms < earliestMs) earliestMs = ms;
    }
    const earliestDate = new Date(earliestMs);
    const startYear = earliestDate.getUTCFullYear();
    const startMonth = earliestDate.getUTCMonth();
    const totalMonths = Math.max(
      12,
      Math.min(24, (endYear - startYear) * 12 + (endMonth - startMonth) + 1),
    );
    for (let idx = totalMonths - 1; idx >= 0; idx--) {
      const d = new Date(Date.UTC(endYear, endMonth - idx, 1));
      const y = d.getUTCFullYear();
      const m = d.getUTCMonth();
      const startDate = toDateKey(Date.UTC(y, m, 1));
      const lastDay = toDateKey(Date.UTC(y, m + 1, 0));
      buckets.push({
        id: formatYearMonth(startDate),
        startDate,
        endDate: lastDay > todayKey ? todayKey : lastDay,
        label: `${m + 1}月`,
        entries: 0,
        milestones: 0,
        pulses: 0,
      });
    }
  }

  const findBucket = (dateKey: string): MutableBucket | undefined => {
    for (let i = buckets.length - 1; i >= 0; i--) {
      const b = buckets[i]!;
      if (dateKey >= b.startDate && dateKey <= b.endDate) return b;
    }
    return undefined;
  };

  for (const e of filteredEntries) {
    const bucket = findBucket(toDateKey(e.occurredAt));
    if (!bucket) continue;
    bucket.entries += 1;
    if (e.kind === "milestone") bucket.milestones += 1;
  }

  for (const p of filteredPulses) {
    const bucket = findBucket(p.date);
    if (!bucket) continue;
    bucket.pulses += Math.max(0, p.turns + p.workspacesCreated + (p.commits ?? 0));
  }

  const scored = buckets.map((b) => ({
    ...b,
    score: b.entries * 2 + b.milestones * 2 + Math.min(b.pulses, 8),
  }));
  const maxScore = scored.reduce((max, b) => Math.max(max, b.score), 0);

  let totalEntries = 0;
  let totalMilestones = 0;
  let totalPulses = 0;
  let activeBuckets = 0;
  const finalBuckets: ActivityBucket[] = scored.map((b) => {
    totalEntries += b.entries;
    totalMilestones += b.milestones;
    totalPulses += b.pulses;
    if (b.score > 0) activeBuckets += 1;
    return {
      ...b,
      level: scoreToLevel(b.score, maxScore),
    };
  });

  return {
    unit,
    buckets: finalBuckets,
    totalEntries,
    totalMilestones,
    totalPulses,
    activeBuckets,
  };
}

export interface TrajectorySnapshotLike {
  readonly date: string;
  readonly projectId: string;
  readonly progress: number;
  readonly phase: MoonPhase;
  readonly note?: string;
}

export interface TrajectoryProjectLike {
  readonly id: string;
  readonly name: string;
  readonly progress: number;
  readonly phase: MoonPhase;
  readonly createdAt: string;
}

export interface TrajectoryPoint {
  readonly date: string;
  readonly label: string;
  readonly progress: number;
  readonly phase: MoonPhase;
  readonly note?: string;
  readonly isRecorded: boolean;
}

export interface ProjectTrajectorySeries {
  readonly projectId: string;
  readonly projectName: string;
  readonly currentProgress: number;
  readonly startProgress: number;
  readonly delta: number;
  readonly points: readonly TrajectoryPoint[];
}

export function computeProjectTrajectory(
  project: TrajectoryProjectLike,
  snapshots: readonly TrajectorySnapshotLike[],
  horizon: MoonHorizon,
  nowMs: number = Date.now(),
  maxTicks = 12,
): ProjectTrajectorySeries {
  const todayKey = toDateKey(nowMs);
  const projectSnaps = snapshots
    .filter((s) => s.projectId === project.id)
    .slice()
    .sort((a, b) => a.date.localeCompare(b.date));

  const horizonDays = HORIZON_DAYS[horizon];
  const createdKey = toDateKey(project.createdAt);
  const earliestSnapKey = projectSnaps[0]?.date ?? createdKey;
  let startKey: string;
  if (horizonDays !== null) {
    startKey = addUtcDays(todayKey, -(horizonDays - 1));
  } else {
    startKey = earliestSnapKey < createdKey ? earliestSnapKey : createdKey;
    const minWindowStart = addUtcDays(todayKey, -30);
    if (startKey > minWindowStart) startKey = minWindowStart;
  }

  const startMs = dateKeyToUtcMs(startKey);
  const endMs = dateKeyToUtcMs(todayKey);
  const spanMs = Math.max(DAY_MS, endMs - startMs);
  const tickCount = Math.max(4, Math.min(maxTicks, Math.round(spanMs / DAY_MS) + 1));

  // Build evenly spaced sample dates ending at todayKey, merging exact snapshot observations.
  const tickDates: string[] = [];
  for (let i = 0; i < tickCount; i++) {
    const ratio = tickCount === 1 ? 1 : i / (tickCount - 1);
    const ms = startMs + Math.round(spanMs * ratio);
    const key = i === tickCount - 1 ? todayKey : toDateKey(ms);
    if (tickDates[tickDates.length - 1] !== key) {
      tickDates.push(key);
    }
  }

  const points: TrajectoryPoint[] = tickDates.map((dateKey, idx) => {
    let latest: TrajectorySnapshotLike | undefined;
    let exact: TrajectorySnapshotLike | undefined;
    for (const snap of projectSnaps) {
      if (snap.date <= dateKey) latest = snap;
      if (snap.date === dateKey) exact = snap;
    }
    const prevTick = idx > 0 ? tickDates[idx - 1]! : "";
    const inPeriod = projectSnaps.filter(
      (snap) => snap.date <= dateKey && (!prevTick || snap.date > prevTick),
    );
    const recorded = exact ?? inPeriod[inPeriod.length - 1];
    const progress = latest
      ? clampProgress(latest.progress)
      : dateKey >= todayKey
        ? clampProgress(project.progress)
        : 0;
    const phase = latest?.phase ?? project.phase;
    return {
      date: dateKey,
      label: formatShortDate(dateKey),
      progress,
      phase,
      ...(recorded?.note ? { note: recorded.note } : {}),
      isRecorded: Boolean(recorded),
    };
  });

  const startProgress = points[0]?.progress ?? 0;
  const currentProgress = clampProgress(project.progress);
  return {
    projectId: project.id,
    projectName: project.name,
    currentProgress,
    startProgress,
    delta: currentProgress - startProgress,
    points,
  };
}

export interface ReportProjectLike {
  readonly id: string;
  readonly name: string;
  readonly phase: MoonPhase;
  readonly progress: number;
  readonly summary: string;
  readonly archived: boolean;
  readonly targetDate?: string;
  readonly lastProgressAt: string | null;
  readonly createdAt: string;
}

export interface ReportMilestoneLike {
  readonly projectId: string;
  readonly title: string;
  readonly status: MoonMilestoneStatus;
  readonly completedAt?: string;
  readonly targetDate?: string;
}

export interface ReportEntryLike {
  readonly projectId: string;
  readonly kind: MoonEntryKind;
  readonly title: string;
  readonly detail?: string;
  readonly progressAfter?: number;
  readonly progressDelta?: number;
  readonly occurredAt: string;
}

export function buildMarkdownReport(
  projects: readonly ReportProjectLike[],
  milestones: readonly ReportMilestoneLike[],
  entries: readonly ReportEntryLike[],
  horizon: MoonHorizon,
  nowMs: number = Date.now(),
): string {
  const todayKey = toDateKey(nowMs);
  const horizonDays = HORIZON_DAYS[horizon];
  const cutoffKey = horizonDays !== null ? addUtcDays(todayKey, -horizonDays) : null;
  const horizonLabel =
    horizon === "30d"
      ? "近 30 天"
      : horizon === "90d"
        ? "近 90 天"
        : horizon === "180d"
          ? "近半年"
          : "全部周期";

  const activeProjects = projects
    .filter((p) => !p.archived)
    .slice()
    .sort((a, b) => (b.lastProgressAt ?? b.createdAt).localeCompare(a.lastProgressAt ?? a.createdAt));

  const projectNames = new Map(projects.map((p) => [p.id, p.name]));
  const inWindowEntries = entries
    .filter((e) => !cutoffKey || toDateKey(e.occurredAt) >= cutoffKey)
    .slice()
    .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt));

  const lines: string[] = [
    `# 月相仪长期进度复盘（${horizonLabel}）`,
    "",
    `生成日期：${todayKey} · 活跃项目：${activeProjects.length} · 周期内记录：${inWindowEntries.length}`,
    "",
    "## 项目月相总览",
    "",
    "| 项目 | 月相阶段 | 进度 | 里程碑 | 最近推进 | 摘要 |",
    "| --- | --- | ---: | ---: | --- | --- |",
  ];

  for (const p of activeProjects) {
    const pMs = milestones.filter((m) => m.projectId === p.id);
    const doneMs = pMs.filter((m) => m.status === "done").length;
    const msText = pMs.length > 0 ? `${doneMs}/${pMs.length}` : "—";
    const lastDate = p.lastProgressAt ? toDateKey(p.lastProgressAt) : "尚无记录";
    const summary = p.summary.replace(/\|/g, "\\|").replace(/\r?\n/g, " ").trim() || "—";
    lines.push(
      `| ${p.name.replace(/\|/g, "\\|")} | ${MOON_PHASE_META[p.phase].zhLabel} | ${p.progress}% | ${msText} | ${lastDate} | ${summary} |`,
    );
  }

  const blockers = inWindowEntries.filter((e) => e.kind === "blocker");
  if (blockers.length > 0) {
    lines.push("", "## 周期内阻碍记录", "");
    for (const b of blockers.slice(0, 20)) {
      const pName = projectNames.get(b.projectId) ?? "未命名项目";
      lines.push(`- **${toDateKey(b.occurredAt)} · ${pName}**：${b.title}`);
    }
  }

  lines.push("", "## 进度时间线", "");
  if (inWindowEntries.length === 0) {
    lines.push("该时间范围内暂无进度记录。");
  } else {
    for (const e of inWindowEntries.slice(0, 100)) {
      const pName = projectNames.get(e.projectId) ?? "未命名项目";
      const pct =
        e.progressAfter !== undefined
          ? `（${e.progressAfter}%${e.progressDelta ? `，${e.progressDelta > 0 ? "+" : ""}${e.progressDelta}%` : ""}）`
          : "";
      lines.push(`- **${toDateKey(e.occurredAt)} · ${pName}**：${e.title}${pct}`);
      if (e.detail?.trim()) {
        lines.push(`  ${e.detail.trim().replace(/\r?\n/g, " ")}`);
      }
    }
  }

  return lines.join("\n");
}
