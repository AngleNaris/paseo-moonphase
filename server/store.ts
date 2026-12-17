/// <reference types="node" />
import { randomUUID } from "node:crypto";
import {
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  watch,
  writeFileSync,
  type FSWatcher,
} from "node:fs";
import { basename, dirname, join } from "node:path";
import {
  MOONPHASE_PLUGIN_ID,
  MOONPHASE_SCHEMA_VERSION,
  MoonPersistedDataSchema,
  type MoonDailyPulse,
  type MoonEntryKind,
  type MoonEntrySource,
  type MoonHorizon,
  type MoonMilestone,
  type MoonMilestoneStatus,
  type MoonPersistedData,
  type MoonPhase,
  type MoonProgressEntry,
  type MoonProgressMode,
  type MoonProject,
  type MoonProposal,
  type MoonSnapshot,
  type MoonStateSnapshot,
  type MoonStreamEvent,
} from "../shared/contracts";
import {
  addUtcDays,
  buildMarkdownReport,
  clampProgress,
  normalizePathKey,
  suggestPhaseForProgress,
  toDateKey,
} from "../shared/moonphase";
import { replaceAtomicFile } from "./atomic-file";
import { resolvePaseoHome } from "./paseo-home";

const MAX_PROJECTS = 500;
const MAX_MILESTONES = 4000;
const MAX_ENTRIES = 6000;
const MAX_PROPOSALS = 120;
const MAX_DISMISSED_KEYS = 512;
const MAX_SNAPSHOTS = 10000;
const PULSE_RETENTION_DAYS = 730;

export function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function defaultMoonphaseStorePath(): string {
  const paseoHome = resolvePaseoHome();
  const pluginId = (process.env.PASEO_PLUGIN_ID?.trim() || MOONPHASE_PLUGIN_ID).replace(
    /[^a-zA-Z0-9._-]/g,
    "_",
  );
  return join(paseoHome, "plugin-data", pluginId, "moonphase-store.json");
}

function emptyPersistedData(): MoonPersistedData {
  return {
    schemaVersion: MOONPHASE_SCHEMA_VERSION,
    seq: 0,
    lastSyncedAt: null,
    lastSignalSyncAt: null,
    lastRemindedAtByProject: {},
    dismissedDedupeKeys: [],
    projects: [],
    milestones: [],
    entries: [],
    proposals: [],
    snapshots: [],
    pulses: [],
  };
}

export interface DiscoveredPaseoProject {
  readonly paseoProjectId: string;
  readonly name: string;
  readonly rootPath?: string;
}

export interface UpsertProjectInput {
  readonly id?: string;
  readonly name: string;
  readonly paseoProjectId?: string | null;
  readonly rootPath?: string | null;
  readonly phase?: MoonPhase;
  readonly progress?: number;
  readonly progressMode?: MoonProgressMode;
  readonly summary?: string;
  readonly targetDate?: string | null;
  readonly archived?: boolean;
  readonly tracked?: boolean;
}

export interface LogProgressInput {
  readonly projectId?: string;
  readonly paseoProjectId?: string;
  readonly projectName?: string;
  readonly rootPath?: string;
  readonly kind?: MoonEntryKind;
  readonly title: string;
  readonly detail?: string;
  readonly progressAfter?: number;
  readonly phaseAfter?: MoonPhase;
  readonly source?: MoonEntrySource;
  readonly dedupeKey?: string;
  readonly evidence?: string;
  readonly agentId?: string;
  readonly workspaceId?: string;
  readonly occurredAt?: string;
}

export interface UpdateProgressEntryInput {
  readonly entryId: string;
  readonly title?: string;
  readonly detail?: string | null;
  readonly kind?: MoonEntryKind;
  readonly progressAfter?: number | null;
  readonly phaseAfter?: MoonPhase | null;
  readonly occurredAt?: string;
}

export interface ProposeProgressInput {
  readonly projectId?: string;
  readonly paseoProjectId?: string;
  readonly projectName?: string;
  readonly rootPath?: string;
  readonly kind?: MoonEntryKind;
  readonly title: string;
  readonly detail?: string;
  readonly suggestedProgress?: number;
  readonly suggestedPhase?: MoonPhase;
  readonly source?: MoonEntrySource;
  readonly dedupeKey?: string;
  readonly evidence?: string;
  readonly agentId?: string;
  readonly agentTitle?: string;
  readonly workspaceId?: string;
  readonly occurredAt?: string;
}

export interface ReviewProposalInput {
  readonly proposalId: string;
  readonly action: "accept" | "dismiss";
  readonly title?: string;
  readonly detail?: string;
  readonly kind?: MoonEntryKind;
  readonly progressAfter?: number;
  readonly phaseAfter?: MoonPhase;
}

export interface UpsertMilestoneInput {
  readonly id?: string;
  readonly projectId: string;
  readonly title: string;
  readonly status?: MoonMilestoneStatus;
  readonly targetDate?: string | null;
  readonly externalRef?: string;
  readonly logOnComplete?: boolean;
}

type Subscriber = (event: MoonStreamEvent) => void;

export class MoonphaseStore {
  private data: MoonPersistedData;
  private readonly listeners = new Set<Subscriber>();
  private disposed = false;
  private lastDiskStamp = "";
  private fsWatcher: FSWatcher | null = null;
  private watchDebounce: ReturnType<typeof setTimeout> | null = null;
  storageError: string | null = null;

  constructor(
    readonly path: string = defaultMoonphaseStorePath(),
    private readonly now: () => Date = () => new Date(),
  ) {
    this.data = this.loadFromDisk(true);
  }

  private readDiskStamp(): string {
    try {
      const st = statSync(this.path);
      return `${st.mtimeMs}:${st.size}`;
    } catch {
      return "";
    }
  }

  private loadFromDisk(backupOnCorrupt: boolean): MoonPersistedData {
    try {
      const raw = readFileSync(this.path, "utf8");
      const parsed = MoonPersistedDataSchema.parse(JSON.parse(raw));
      this.lastDiskStamp = this.readDiskStamp();
      this.storageError = null;
      return parsed;
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code;
      if (code === "ENOENT") {
        this.lastDiskStamp = "";
        return emptyPersistedData();
      }
      const msg = errorText(err);
      this.storageError = `进度数据读取失败，已备份原文件并重置：${msg}`;
      console.warn("[paseo-moonphase] state load failed:", msg);
      if (backupOnCorrupt) {
        try {
          const backup = `${this.path}.corrupt.${Date.now()}.bak`;
          renameSync(this.path, backup);
        } catch {
          // Ignore backup error if path is unreadable.
        }
      }
      this.lastDiskStamp = "";
      return emptyPersistedData();
    }
  }

  /**
   * Keeps the in-memory snapshot aligned with external writers (such as the stdio MCP server or CLI).
   */
  syncFromDiskIfChanged(): boolean {
    if (this.disposed) return false;
    const stamp = this.readDiskStamp();
    if (!stamp || stamp === this.lastDiskStamp) return false;
    try {
      const raw = readFileSync(this.path, "utf8");
      const next = MoonPersistedDataSchema.parse(JSON.parse(raw));
      this.data = next;
      this.lastDiskStamp = stamp;
      this.storageError = null;
      return true;
    } catch {
      return false;
    }
  }

  startExternalWatch(): void {
    if (this.disposed || this.fsWatcher) return;
    try {
      const dir = dirname(this.path);
      const targetName = basename(this.path).toLowerCase();
      mkdirSync(dir, { recursive: true, mode: 0o700 });
      this.fsWatcher = watch(dir, (_eventType, filename) => {
        if (this.disposed) return;
        if (filename && filename.toString().toLowerCase() !== targetName) return;
        if (this.watchDebounce) clearTimeout(this.watchDebounce);
        this.watchDebounce = setTimeout(() => {
          this.watchDebounce = null;
          if (this.syncFromDiskIfChanged()) {
            const event: MoonStreamEvent = {
              type: "updated",
              seq: this.data.seq,
              reason: "external.write",
            };
            for (const listener of this.listeners) {
              listener(event);
            }
          }
        }, 200);
        this.watchDebounce.unref?.();
      });
      this.fsWatcher.unref?.();
    } catch {
      // Ignore watch setup failures on restricted filesystems.
    }
  }

  snapshot(): MoonStateSnapshot {
    this.syncFromDiskIfChanged();
    return {
      ...this.data,
      lastRemindedAtByProject: { ...this.data.lastRemindedAtByProject },
      dismissedDedupeKeys: this.data.dismissedDedupeKeys.slice(),
      projects: this.data.projects.slice(),
      milestones: this.data.milestones.slice(),
      entries: this.data.entries.slice(),
      proposals: this.data.proposals.slice(),
      snapshots: this.data.snapshots.slice(),
      pulses: this.data.pulses.slice(),
      storagePath: this.path,
      storageError: this.storageError,
    };
  }

  dispose(): void {
    this.disposed = true;
    if (this.watchDebounce) {
      clearTimeout(this.watchDebounce);
      this.watchDebounce = null;
    }
    try {
      this.fsWatcher?.close();
    } catch {
      // Ignore watcher close failure.
    }
    this.fsWatcher = null;
    this.listeners.clear();
  }

  subscribe(
    push: (event: MoonStreamEvent) => Promise<void> | void,
    signal: AbortSignal,
    onClose?: () => void,
  ): void {
    if (signal.aborted || this.disposed) {
      onClose?.();
      return;
    }
    let closed = false;
    const listener: Subscriber = (event) => {
      if (closed || signal.aborted) return;
      try {
        const res = push(event);
        if (res && typeof (res as Promise<void>).catch === "function") {
          void (res as Promise<void>).catch(() => close());
        }
      } catch {
        close();
      }
    };
    const close = () => {
      if (closed) return;
      closed = true;
      this.listeners.delete(listener);
      signal.removeEventListener("abort", close);
      onClose?.();
    };
    this.listeners.add(listener);
    signal.addEventListener("abort", close, { once: true });
    listener({ type: "connected", seq: this.data.seq });
  }

  findProjectByMatch(match: {
    projectId?: string | null;
    paseoProjectId?: string | null;
    rootPath?: string | null;
    name?: string | null;
  }): MoonProject | undefined {
    this.syncFromDiskIfChanged();
    return this.findProjectInDraft(this.data, match);
  }

  syncProjects(discovered: readonly DiscoveredPaseoProject[]): {
    addedCount: number;
    linkedCount: number;
    totalDiscovered: number;
    state: MoonStateSnapshot;
  } {
    const nowIso = this.now().toISOString();
    let addedCount = 0;
    let linkedCount = 0;

    this.commit((draft) => {
      draft.lastSyncedAt = nowIso;
      for (const item of discovered) {
        const cleanName = item.name.trim();
        if (!cleanName) continue;
        const normRoot = normalizePathKey(item.rootPath);
        const existing = draft.projects.find(
          (p) =>
            (item.paseoProjectId && p.paseoProjectId === item.paseoProjectId) ||
            (normRoot && normalizePathKey(p.rootPath) === normRoot),
        );
        if (existing) {
          let touched = false;
          if (item.paseoProjectId && existing.paseoProjectId !== item.paseoProjectId) {
            existing.paseoProjectId = item.paseoProjectId;
            touched = true;
          }
          if (item.rootPath && !existing.rootPath) {
            existing.rootPath = item.rootPath;
            touched = true;
          }
          if (touched) {
            existing.updatedAt = nowIso;
            linkedCount += 1;
          }
          continue;
        }
        if (draft.projects.length >= MAX_PROJECTS) continue;
        const project: MoonProject = {
          id: `proj_${randomUUID().slice(0, 12)}`,
          name: cleanName.slice(0, 160),
          ...(item.paseoProjectId ? { paseoProjectId: item.paseoProjectId } : {}),
          ...(item.rootPath ? { rootPath: item.rootPath } : {}),
          phase: "new_moon",
          progress: 0,
          progressMode: "milestones",
          summary: "",
          archived: false,
          tracked: false,
          createdAt: nowIso,
          updatedAt: nowIso,
          lastProgressAt: null,
        };
        draft.projects.push(project);
        addedCount += 1;
      }
    }, "sync");

    return {
      addedCount,
      linkedCount,
      totalDiscovered: discovered.length,
      state: this.snapshot(),
    };
  }

  upsertProject(input: UpsertProjectInput): { project: MoonProject; state: MoonStateSnapshot } {
    const cleanName = input.name.trim();
    if (!cleanName) {
      throw new Error("项目名称不能为空");
    }
    const nowIso = this.now().toISOString();
    const todayKey = toDateKey(nowIso);
    let saved!: MoonProject;

    this.commit((draft) => {
      const idx = input.id ? draft.projects.findIndex((p) => p.id === input.id) : -1;
      if (idx >= 0) {
        const prev = draft.projects[idx]!;
        const nextProgress =
          input.progress !== undefined ? clampProgress(input.progress) : prev.progress;
        const nextPhase =
          input.phase !== undefined
            ? input.phase
            : input.progress !== undefined
              ? suggestPhaseForProgress(nextProgress, prev.phase)
              : prev.phase;
        const progressChanged = nextProgress !== prev.progress || nextPhase !== prev.phase;
        const updated: MoonProject = {
          ...prev,
          name: cleanName.slice(0, 160),
          phase: nextPhase,
          progress: nextProgress,
          progressMode: input.progressMode ?? prev.progressMode,
          summary: input.summary !== undefined ? input.summary.trim().slice(0, 400) : prev.summary,
          archived: input.archived ?? prev.archived,
          tracked: input.tracked ?? prev.tracked,
          updatedAt: nowIso,
          lastProgressAt: progressChanged ? nowIso : prev.lastProgressAt,
          ...(input.paseoProjectId === null
            ? { paseoProjectId: undefined }
            : input.paseoProjectId !== undefined
              ? { paseoProjectId: input.paseoProjectId.trim() || undefined }
              : {}),
          ...(input.rootPath === null
            ? { rootPath: undefined }
            : input.rootPath !== undefined
              ? { rootPath: input.rootPath.trim() || undefined }
              : {}),
          ...(input.targetDate === null
            ? { targetDate: undefined }
            : input.targetDate !== undefined
              ? { targetDate: input.targetDate }
              : {}),
        };
        draft.projects[idx] = updated;
        if (progressChanged) {
          this.upsertSnapshotInDraft(draft, {
            date: todayKey,
            projectId: updated.id,
            progress: updated.progress,
            phase: updated.phase,
          });
        }
        saved = updated;
      } else {
        if (draft.projects.length >= MAX_PROJECTS) {
          throw new Error(`项目数量已达上限（${MAX_PROJECTS}）`);
        }
        const initialProgress = input.progress !== undefined ? clampProgress(input.progress) : 0;
        const initialPhase = input.phase ?? suggestPhaseForProgress(initialProgress);
        const created: MoonProject = {
          id: input.id?.trim() || `proj_${randomUUID().slice(0, 12)}`,
          name: cleanName.slice(0, 160),
          ...(input.paseoProjectId?.trim() ? { paseoProjectId: input.paseoProjectId.trim() } : {}),
          ...(input.rootPath?.trim() ? { rootPath: input.rootPath.trim() } : {}),
          phase: initialPhase,
          progress: initialProgress,
          progressMode: input.progressMode ?? "manual",
          summary: (input.summary ?? "").trim().slice(0, 400),
          ...(input.targetDate ? { targetDate: input.targetDate } : {}),
          archived: input.archived ?? false,
          tracked: input.tracked ?? false,
          createdAt: nowIso,
          updatedAt: nowIso,
          lastProgressAt: initialProgress > 0 ? nowIso : null,
        };
        draft.projects.push(created);
        if (created.progress > 0) {
          this.upsertSnapshotInDraft(draft, {
            date: todayKey,
            projectId: created.id,
            progress: created.progress,
            phase: created.phase,
            note: "项目加入月相仪",
          });
        }
        saved = created;
      }
    }, "project.upsert");

    return { project: saved, state: this.snapshot() };
  }

  setTracking(changes: readonly { projectId: string; tracked: boolean }[]): MoonStateSnapshot {
    const now = this.now().toISOString();
    // Apply only the user's edits. Other projects may have changed while the picker was open.
    this.commit(draft => {
      const projects = new Map(draft.projects.map(p => [p.id, p]));
      for (const { projectId, tracked } of changes) {
        const project = projects.get(projectId);
        if (!project || project.archived) throw new Error("项目已变更，请重新选择");
        project.tracked = tracked;
        project.updatedAt = now;
      }
    }, "projects.track");
    return this.snapshot();
  }

  deleteProject(projectId: string): { deleted: boolean; state: MoonStateSnapshot } {
    let deleted = false;
    this.commit((draft) => {
      const before = draft.projects.length;
      draft.projects = draft.projects.filter((p) => p.id !== projectId);
      deleted = draft.projects.length < before;
      if (deleted) {
        draft.milestones = draft.milestones.filter((m) => m.projectId !== projectId);
        draft.entries = draft.entries.filter((e) => e.projectId !== projectId);
        draft.proposals = draft.proposals.filter((p) => p.projectId !== projectId);
        draft.snapshots = draft.snapshots.filter((s) => s.projectId !== projectId);
        draft.pulses = draft.pulses.filter((p) => p.projectId !== projectId);
        delete draft.lastRemindedAtByProject[projectId];
      }
    }, "project.delete");
    return { deleted, state: this.snapshot() };
  }

  logProgress(input: LogProgressInput): {
    entry: MoonProgressEntry;
    project: MoonProject;
    deduplicated?: boolean;
    state: MoonStateSnapshot;
  } {
    const cleanTitle = input.title.trim();
    if (!cleanTitle) {
      throw new Error("进展内容不能为空");
    }
    const cleanDedupeKey = input.dedupeKey?.trim() || undefined;
    const nowIso = this.now().toISOString();
    const occurredAt =
      input.occurredAt && Number.isFinite(Date.parse(input.occurredAt))
        ? new Date(Date.parse(input.occurredAt)).toISOString()
        : nowIso;
    const occurredDateKey = toDateKey(occurredAt);

    let savedEntry!: MoonProgressEntry;
    let savedProject!: MoonProject;
    let deduplicated = false;

    this.commit((draft) => {
      if (cleanDedupeKey) {
        const existingEntry = draft.entries.find((e) => e.dedupeKey === cleanDedupeKey);
        if (existingEntry) {
          const existingProj = draft.projects.find((p) => p.id === existingEntry.projectId);
          if (existingProj) {
            savedEntry = existingEntry;
            savedProject = { ...existingProj };
            deduplicated = true;
            return;
          }
        }
      }

      let project = this.findProjectInDraft(draft, {
        projectId: input.projectId,
        paseoProjectId: input.paseoProjectId,
        rootPath: input.rootPath,
        name: input.projectName,
      });

      if (!project) {
        const inferredName =
          input.projectName?.trim() ||
          (input.rootPath ? basename(input.rootPath.replace(/[\\/]+$/, "")) : "") ||
          "未命名项目";
        if (draft.projects.length >= MAX_PROJECTS) {
          throw new Error(`项目数量已达上限（${MAX_PROJECTS}）`);
        }
        const initialProgress =
          input.progressAfter !== undefined ? clampProgress(input.progressAfter) : 0;
        const initialPhase = input.phaseAfter ?? suggestPhaseForProgress(initialProgress);
        project = {
          id: `proj_${randomUUID().slice(0, 12)}`,
          name: inferredName.slice(0, 160),
          ...(input.paseoProjectId ? { paseoProjectId: input.paseoProjectId } : {}),
          ...(input.rootPath ? { rootPath: input.rootPath } : {}),
          phase: initialPhase,
          progress: initialProgress,
          progressMode: "manual",
          summary: "",
          archived: false,
          tracked: false,
          createdAt: occurredAt,
          updatedAt: nowIso,
          lastProgressAt: occurredAt,
        };
        draft.projects.push(project);
      }

      const prevProgress = project.progress;
      const prevPhase = project.phase;
      const nextProgress =
        input.progressAfter !== undefined ? clampProgress(input.progressAfter) : prevProgress;
      const nextPhase =
        input.phaseAfter !== undefined
          ? input.phaseAfter
          : input.progressAfter !== undefined
            ? suggestPhaseForProgress(nextProgress, prevPhase)
            : prevPhase;
      const progressDelta =
        input.progressAfter !== undefined ? nextProgress - prevProgress : undefined;

      const entry: MoonProgressEntry = {
        id: `ent_${randomUUID().slice(0, 12)}`,
        projectId: project.id,
        kind:
          input.kind ??
          (nextPhase !== prevPhase && input.progressAfter === undefined
            ? "phase_change"
            : "checkpoint"),
        title: cleanTitle.slice(0, 240),
        ...(input.detail?.trim() ? { detail: input.detail.trim().slice(0, 2000) } : {}),
        ...(input.progressAfter !== undefined ? { progressAfter: nextProgress } : {}),
        ...(progressDelta !== undefined && progressDelta !== 0 ? { progressDelta } : {}),
        ...(nextPhase !== prevPhase ? { phaseBefore: prevPhase, phaseAfter: nextPhase } : {}),
        source: input.source ?? "manual",
        ...(cleanDedupeKey ? { dedupeKey: cleanDedupeKey } : {}),
        ...(input.evidence?.trim() ? { evidence: input.evidence.trim().slice(0, 400) } : {}),
        ...(input.agentId?.trim() ? { agentId: input.agentId.trim().slice(0, 160) } : {}),
        ...(input.workspaceId ? { workspaceId: input.workspaceId } : {}),
        occurredAt,
        createdAt: nowIso,
      };

      draft.entries.push(entry);
      if (draft.entries.length > MAX_ENTRIES) {
        draft.entries.sort((a, b) => b.occurredAt.localeCompare(a.occurredAt));
        draft.entries = draft.entries.slice(0, MAX_ENTRIES);
      }

      const isSameOrLaterDay =
        !project.lastProgressAt ||
        toDateKey(occurredAt) >= toDateKey(project.lastProgressAt);
      if (isSameOrLaterDay) {
        project.progress = nextProgress;
        project.phase = nextPhase;
        if (!project.lastProgressAt || occurredAt >= project.lastProgressAt) {
          project.lastProgressAt = occurredAt;
        }
      }
      if (input.progressAfter !== undefined) {
        project.progressMode = "manual";
      }
      project.updatedAt = nowIso;

      if (input.progressAfter !== undefined || input.phaseAfter !== undefined) {
        this.upsertSnapshotInDraft(draft, {
          date: occurredDateKey,
          projectId: project.id,
          progress: nextProgress,
          phase: nextPhase,
          note: cleanTitle.slice(0, 200),
        });
      }

      savedEntry = entry;
      savedProject = { ...project };
    }, "progress.log", !deduplicated);

    return {
      entry: savedEntry,
      project: savedProject,
      ...(deduplicated ? { deduplicated: true } : {}),
      state: this.snapshot(),
    };
  }

  updateProgressEntry(input: UpdateProgressEntryInput): {
    entry: MoonProgressEntry;
    project: MoonProject;
    state: MoonStateSnapshot;
  } {
    const nowIso = this.now().toISOString();
    let savedEntry!: MoonProgressEntry;
    let savedProject!: MoonProject;

    this.commit((draft) => {
      const idx = draft.entries.findIndex((e) => e.id === input.entryId);
      if (idx < 0) {
        throw new Error("找不到要修改的进展记录");
      }
      const prev = draft.entries[idx]!;
      const project = draft.projects.find((p) => p.id === prev.projectId);
      if (!project) {
        throw new Error("找不到该记录所属的项目");
      }
      const nextTitle = input.title !== undefined ? input.title.trim() : prev.title;
      if (!nextTitle) {
        throw new Error("进展标题不能为空");
      }
      const nextOccurredAt =
        input.occurredAt && Number.isFinite(Date.parse(input.occurredAt))
          ? new Date(Date.parse(input.occurredAt)).toISOString()
          : prev.occurredAt;

      const updated: MoonProgressEntry = {
        ...prev,
        title: nextTitle.slice(0, 240),
        kind: input.kind ?? prev.kind,
        occurredAt: nextOccurredAt,
        updatedAt: nowIso,
        ...(input.detail === null
          ? { detail: undefined }
          : input.detail !== undefined
            ? { detail: input.detail.trim().slice(0, 2000) || undefined }
            : {}),
        ...(input.progressAfter === null
          ? { progressAfter: undefined, progressDelta: undefined }
          : input.progressAfter !== undefined
            ? { progressAfter: clampProgress(input.progressAfter) }
            : {}),
        ...(input.phaseAfter === null
          ? { phaseAfter: undefined }
          : input.phaseAfter !== undefined
            ? { phaseAfter: input.phaseAfter }
            : {}),
      };
      draft.entries[idx] = updated;

      // Keep snapshot & project progress in sync if this entry holds the latest progress value.
      const projectEntries = draft.entries
        .filter((e) => e.projectId === project.id)
        .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt));
      const latestWithProgress = projectEntries.find((e) => e.progressAfter !== undefined);
      if (latestWithProgress && latestWithProgress.id === updated.id && updated.progressAfter !== undefined) {
        project.progress = updated.progressAfter;
        project.phase =
          updated.phaseAfter ?? suggestPhaseForProgress(updated.progressAfter, project.phase);
        project.updatedAt = nowIso;
      }
      if (updated.progressAfter !== undefined) {
        this.upsertSnapshotInDraft(draft, {
          date: toDateKey(updated.occurredAt),
          projectId: project.id,
          progress: updated.progressAfter,
          phase: updated.phaseAfter ?? project.phase,
          note: updated.title.slice(0, 200),
        });
      }

      savedEntry = updated;
      savedProject = { ...project };
    }, "progress.update");

    return { entry: savedEntry, project: savedProject, state: this.snapshot() };
  }

  deleteProgressEntry(entryId: string): { deleted: boolean; state: MoonStateSnapshot } {
    let deleted = false;
    this.commit((draft) => {
      const before = draft.entries.length;
      draft.entries = draft.entries.filter((e) => e.id !== entryId);
      deleted = draft.entries.length < before;
    }, "progress.delete");
    return { deleted, state: this.snapshot() };
  }

  proposeProgress(input: ProposeProgressInput): {
    proposal: MoonProposal | null;
    deduplicated: boolean;
    state: MoonStateSnapshot;
  } {
    const cleanTitle = input.title.trim();
    if (!cleanTitle) {
      return { proposal: null, deduplicated: false, state: this.snapshot() };
    }
    const cleanDedupeKey = input.dedupeKey?.trim() || undefined;
    const nowIso = this.now().toISOString();
    const occurredAt =
      input.occurredAt && Number.isFinite(Date.parse(input.occurredAt))
        ? new Date(Date.parse(input.occurredAt)).toISOString()
        : nowIso;

    let saved: MoonProposal | null = null;
    let deduplicated = false;
    let mutated = false;

    this.commit((draft) => {
      if (cleanDedupeKey) {
        if (draft.dismissedDedupeKeys.includes(cleanDedupeKey)) {
          deduplicated = true;
          return;
        }
        const existingEntry = draft.entries.find((e) => e.dedupeKey === cleanDedupeKey);
        if (existingEntry) {
          deduplicated = true;
          return;
        }
        const existingProposal = draft.proposals.find((p) => p.dedupeKey === cleanDedupeKey);
        if (existingProposal) {
          saved = existingProposal;
          deduplicated = true;
          return;
        }
      }

      const project = this.findProjectInDraft(draft, {
        projectId: input.projectId,
        paseoProjectId: input.paseoProjectId,
        rootPath: input.rootPath,
        name: input.projectName,
      });
      if (!project?.tracked || project.archived) return;

      const proposal: MoonProposal = {
        id: `prop_${randomUUID().slice(0, 12)}`,
        projectId: project.id,
        kind: input.kind ?? "checkpoint",
        title: cleanTitle.slice(0, 240),
        ...(input.detail?.trim() ? { detail: input.detail.trim().slice(0, 2000) } : {}),
        ...(input.suggestedProgress !== undefined
          ? { suggestedProgress: clampProgress(input.suggestedProgress) }
          : {}),
        ...(input.suggestedPhase ? { suggestedPhase: input.suggestedPhase } : {}),
        source: input.source ?? "turn",
        ...(cleanDedupeKey ? { dedupeKey: cleanDedupeKey } : {}),
        ...(input.evidence?.trim() ? { evidence: input.evidence.trim().slice(0, 400) } : {}),
        ...(input.agentId?.trim() ? { agentId: input.agentId.trim().slice(0, 160) } : {}),
        ...(input.agentTitle?.trim() ? { agentTitle: input.agentTitle.trim().slice(0, 160) } : {}),
        ...(input.workspaceId ? { workspaceId: input.workspaceId } : {}),
        status: "pending",
        occurredAt,
        createdAt: nowIso,
      };

      draft.proposals.push(proposal);
      const pending = draft.proposals.filter((p) => p.status === "pending").slice(-MAX_PROPOSALS);
      const resolved = draft.proposals.filter((p) => p.status !== "pending").slice(-40);
      draft.proposals = [...pending, ...resolved];
      saved = proposal;
      mutated = true;
    }, "proposal.created", false);

    return {
      proposal: saved,
      deduplicated: deduplicated || !mutated,
      state: this.snapshot(),
    };
  }

  reviewProposal(input: ReviewProposalInput): {
    proposal: MoonProposal;
    entry?: MoonProgressEntry;
    project?: MoonProject;
    state: MoonStateSnapshot;
  } {
    const nowIso = this.now().toISOString();
    let savedProposal!: MoonProposal;
    let createdEntry: MoonProgressEntry | undefined;
    let updatedProject: MoonProject | undefined;

    this.commit((draft) => {
      const idx = draft.proposals.findIndex((p) => p.id === input.proposalId);
      if (idx < 0) {
        throw new Error("找不到待确认的进展提议");
      }
      const prev = draft.proposals[idx]!;
      if (prev.status !== "pending") {
        savedProposal = prev;
        return;
      }

      if (input.action === "dismiss") {
        const dismissed: MoonProposal = {
          ...prev,
          status: "dismissed",
          resolvedAt: nowIso,
        };
        draft.proposals[idx] = dismissed;
        if (prev.dedupeKey && !draft.dismissedDedupeKeys.includes(prev.dedupeKey)) {
          draft.dismissedDedupeKeys = [...draft.dismissedDedupeKeys, prev.dedupeKey].slice(
            -MAX_DISMISSED_KEYS,
          );
        }
        savedProposal = dismissed;
        return;
      }

      const project = draft.projects.find((p) => p.id === prev.projectId);
      if (!project) {
        throw new Error("提议关联的项目不存在");
      }
      const finalTitle = (input.title ?? prev.title).trim();
      if (!finalTitle) {
        throw new Error("进展摘要不能为空");
      }
      const finalProgress = input.progressAfter ?? prev.suggestedProgress;
      const finalPhase = input.phaseAfter ?? prev.suggestedPhase;
      const prevProgress = project.progress;
      const prevPhase = project.phase;
      const nextProgress =
        finalProgress !== undefined ? clampProgress(finalProgress) : prevProgress;
      const nextPhase =
        finalPhase !== undefined
          ? finalPhase
          : finalProgress !== undefined
            ? suggestPhaseForProgress(nextProgress, prevPhase)
            : prevPhase;
      const delta = finalProgress !== undefined ? nextProgress - prevProgress : undefined;

      const entry: MoonProgressEntry = {
        id: `ent_${randomUUID().slice(0, 12)}`,
        projectId: project.id,
        kind: input.kind ?? prev.kind,
        title: finalTitle.slice(0, 240),
        ...((input.detail ?? prev.detail)?.trim()
          ? { detail: (input.detail ?? prev.detail)!.trim().slice(0, 2000) }
          : {}),
        ...(finalProgress !== undefined ? { progressAfter: nextProgress } : {}),
        ...(delta !== undefined && delta !== 0 ? { progressDelta: delta } : {}),
        ...(nextPhase !== prevPhase ? { phaseBefore: prevPhase, phaseAfter: nextPhase } : {}),
        source: prev.source,
        ...(prev.dedupeKey ? { dedupeKey: prev.dedupeKey } : {}),
        ...(prev.evidence ? { evidence: prev.evidence } : {}),
        ...(prev.agentId ? { agentId: prev.agentId } : {}),
        ...(prev.workspaceId ? { workspaceId: prev.workspaceId } : {}),
        occurredAt: prev.occurredAt,
        createdAt: nowIso,
      };

      draft.entries.push(entry);
      if (draft.entries.length > MAX_ENTRIES) {
        draft.entries.sort((a, b) => b.occurredAt.localeCompare(a.occurredAt));
        draft.entries = draft.entries.slice(0, MAX_ENTRIES);
      }

      if (!project.lastProgressAt || prev.occurredAt >= project.lastProgressAt) {
        project.progress = nextProgress;
        project.phase = nextPhase;
        project.lastProgressAt = prev.occurredAt;
      }
      if (finalProgress !== undefined) {
        project.progressMode = "manual";
      }
      project.updatedAt = nowIso;
      if (finalProgress !== undefined || finalPhase !== undefined) {
        this.upsertSnapshotInDraft(draft, {
          date: toDateKey(prev.occurredAt),
          projectId: project.id,
          progress: nextProgress,
          phase: nextPhase,
          note: finalTitle.slice(0, 200),
        });
      }

      const accepted: MoonProposal = {
        ...prev,
        status: "accepted",
        resolvedAt: nowIso,
      };
      draft.proposals[idx] = accepted;
      savedProposal = accepted;
      createdEntry = entry;
      updatedProject = { ...project };
    }, "proposal.reviewed");

    return {
      proposal: savedProposal,
      ...(createdEntry ? { entry: createdEntry } : {}),
      ...(updatedProject ? { project: updatedProject } : {}),
      state: this.snapshot(),
    };
  }

  upsertMilestone(input: UpsertMilestoneInput): {
    milestone: MoonMilestone;
    project: MoonProject;
    state: MoonStateSnapshot;
  } {
    const cleanTitle = input.title.trim();
    if (!cleanTitle) {
      throw new Error("里程碑名称不能为空");
    }
    const nowIso = this.now().toISOString();
    const todayKey = toDateKey(nowIso);
    let savedMilestone!: MoonMilestone;
    let savedProject!: MoonProject;

    this.commit((draft) => {
      const project = draft.projects.find((p) => p.id === input.projectId);
      if (!project) {
        throw new Error("找不到目标项目");
      }

      const cleanExternalRef = input.externalRef?.trim() || undefined;
      let idx = input.id ? draft.milestones.findIndex((m) => m.id === input.id) : -1;
      if (idx < 0 && cleanExternalRef) {
        idx = draft.milestones.findIndex(
          (m) => m.projectId === project.id && m.externalRef === cleanExternalRef,
        );
      }
      let becameDone = false;
      if (idx >= 0) {
        const prev = draft.milestones[idx]!;
        const nextStatus: MoonMilestoneStatus = input.status ?? prev.status;
        becameDone = prev.status !== "done" && nextStatus === "done";
        const updated: MoonMilestone = {
          ...prev,
          title: cleanTitle.slice(0, 200),
          status: nextStatus,
          ...(cleanExternalRef ? { externalRef: cleanExternalRef } : {}),
          ...(input.targetDate === null
            ? { targetDate: undefined }
            : input.targetDate !== undefined
              ? { targetDate: input.targetDate }
              : {}),
          completedAt: nextStatus === "done" ? prev.completedAt ?? nowIso : undefined,
          updatedAt: nowIso,
        };
        draft.milestones[idx] = updated;
        savedMilestone = updated;
      } else {
        if (draft.milestones.length >= MAX_MILESTONES) {
          throw new Error(`里程碑总数已达上限（${MAX_MILESTONES}）`);
        }
        const projectMilestones = draft.milestones.filter((m) => m.projectId === project.id);
        const status: MoonMilestoneStatus = input.status ?? "planned";
        becameDone = status === "done";
        const created: MoonMilestone = {
          id: input.id?.trim() || `ms_${randomUUID().slice(0, 12)}`,
          projectId: project.id,
          title: cleanTitle.slice(0, 200),
          status,
          ...(cleanExternalRef ? { externalRef: cleanExternalRef } : {}),
          ...(input.targetDate ? { targetDate: input.targetDate } : {}),
          ...(status === "done" ? { completedAt: nowIso } : {}),
          order: projectMilestones.length,
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        draft.milestones.push(created);
        savedMilestone = created;
      }

      const prevProgress = project.progress;
      const prevPhase = project.phase;
      const pMilestones = draft.milestones.filter((m) => m.projectId === project.id);
      if (project.progressMode === "milestones" && pMilestones.length > 0) {
        const doneCount = pMilestones.filter((m) => m.status === "done").length;
        project.progress = clampProgress((doneCount / pMilestones.length) * 100);
        project.phase = suggestPhaseForProgress(project.progress, project.phase);
      }

      if (becameDone && input.logOnComplete !== false) {
        project.lastProgressAt = nowIso;
        const delta = project.progress - prevProgress;
        draft.entries.push({
          id: `ent_${randomUUID().slice(0, 12)}`,
          projectId: project.id,
          kind: "milestone",
          title: `完成里程碑：${savedMilestone.title}`.slice(0, 240),
          progressAfter: project.progress,
          ...(delta !== 0 ? { progressDelta: delta } : {}),
          ...(project.phase !== prevPhase
            ? { phaseBefore: prevPhase, phaseAfter: project.phase }
            : {}),
          milestoneId: savedMilestone.id,
          source: "manual",
          occurredAt: nowIso,
          createdAt: nowIso,
        });
      }

      project.updatedAt = nowIso;
      if (
        project.progress !== prevProgress ||
        project.phase !== prevPhase ||
        (becameDone && input.logOnComplete !== false)
      ) {
        this.upsertSnapshotInDraft(draft, {
          date: todayKey,
          projectId: project.id,
          progress: project.progress,
          phase: project.phase,
          note: becameDone ? `完成里程碑：${savedMilestone.title}`.slice(0, 200) : undefined,
        });
      }
      savedProject = { ...project };
    }, "milestone.upsert");

    return { milestone: savedMilestone, project: savedProject, state: this.snapshot() };
  }

  deleteMilestone(milestoneId: string): { deleted: boolean; state: MoonStateSnapshot } {
    let deleted = false;
    const nowIso = this.now().toISOString();
    const todayKey = toDateKey(nowIso);

    this.commit((draft) => {
      const target = draft.milestones.find((m) => m.id === milestoneId);
      if (!target) return;
      draft.milestones = draft.milestones.filter((m) => m.id !== milestoneId);
      deleted = true;
      const project = draft.projects.find((p) => p.id === target.projectId);
      if (project && project.progressMode === "milestones") {
        const remaining = draft.milestones.filter((m) => m.projectId === project.id);
        if (remaining.length > 0) {
          const doneCount = remaining.filter((m) => m.status === "done").length;
          project.progress = clampProgress((doneCount / remaining.length) * 100);
          project.phase = suggestPhaseForProgress(project.progress, project.phase);
          project.updatedAt = nowIso;
          this.upsertSnapshotInDraft(draft, {
            date: todayKey,
            projectId: project.id,
            progress: project.progress,
            phase: project.phase,
          });
        }
      }
    }, "milestone.delete");

    return { deleted, state: this.snapshot() };
  }

  recordActivityPulse(
    match: {
      projectId?: string | null;
      paseoProjectId?: string | null;
      rootPath?: string | null;
      name?: string | null;
    },
    kind: "turn" | "workspace",
    occurredAtIso?: string,
  ): boolean {
    const project = this.findProjectByMatch(match);
    if (!project?.tracked || project.archived) return false;

    const nowIso = occurredAtIso ?? this.now().toISOString();
    const dateKey = toDateKey(nowIso);
    const cutoffKey = addUtcDays(dateKey, -PULSE_RETENTION_DAYS);

    this.commit(
      (draft) => {
        const existing = draft.pulses.find(
          (p) => p.projectId === project.id && p.date === dateKey,
        );
        if (existing) {
          if (kind === "turn") existing.turns += 1;
          else existing.workspacesCreated += 1;
        } else {
          const created: MoonDailyPulse = {
            date: dateKey,
            projectId: project.id,
            turns: kind === "turn" ? 1 : 0,
            workspacesCreated: kind === "workspace" ? 1 : 0,
            commits: 0,
          };
          draft.pulses.push(created);
        }
        draft.pulses = draft.pulses.filter((p) => p.date >= cutoffKey);
      },
      "pulse.recorded",
      false,
    );

    return true;
  }

  applyGitSyncResult(
    projectId: string,
    payload: {
      dailyCommits: ReadonlyMap<string, number>;
      latestCommitAt: string | null;
      entries: readonly {
        dedupeKey: string;
        kind: MoonEntryKind;
        title: string;
        detail?: string;
        evidence?: string;
        occurredAt: string;
      }[];
    },
  ): { commitsIndexed: number; entriesAdded: number } {
    const nowIso = this.now().toISOString();
    const cutoffKey = addUtcDays(toDateKey(nowIso), -PULSE_RETENTION_DAYS);
    let commitsIndexed = 0;
    let entriesAdded = 0;

    this.commit(
      (draft) => {
        const project = draft.projects.find((p) => p.id === projectId);
        if (!project?.tracked || project.archived) return;

        for (const [dateKey, count] of payload.dailyCommits.entries()) {
          if (dateKey < cutoffKey || count <= 0) continue;
          commitsIndexed += count;
          const existing = draft.pulses.find(
            (p) => p.projectId === project.id && p.date === dateKey,
          );
          if (existing) {
            existing.commits = Math.max(existing.commits ?? 0, count);
          } else {
            draft.pulses.push({
              date: dateKey,
              projectId: project.id,
              turns: 0,
              workspacesCreated: 0,
              commits: count,
            });
          }
        }
        draft.pulses = draft.pulses.filter((p) => p.date >= cutoffKey);

        for (const item of payload.entries) {
          if (draft.dismissedDedupeKeys.includes(item.dedupeKey)) continue;
          const previous = draft.entries.find(e => e.dedupeKey === item.dedupeKey);
          if (previous) {
            // A daily digest is still evolving. Keep the ID and any human corrections.
            if (previous.source === "git" && !previous.updatedAt &&
                item.dedupeKey.startsWith("git:day:") && item.occurredAt > previous.occurredAt) {
              previous.title = item.title.slice(0, 240);
              previous.detail = item.detail?.slice(0, 2000);
              previous.evidence = item.evidence?.slice(0, 400);
              previous.occurredAt = item.occurredAt;
            }
            continue;
          }
          draft.entries.push({
            id: `ent_${randomUUID().slice(0, 12)}`,
            projectId: project.id,
            kind: item.kind,
            title: item.title.slice(0, 240),
            ...(item.detail ? { detail: item.detail.slice(0, 2000) } : {}),
            source: "git",
            dedupeKey: item.dedupeKey,
            ...(item.evidence ? { evidence: item.evidence.slice(0, 400) } : {}),
            occurredAt: item.occurredAt,
            createdAt: nowIso,
          });
          entriesAdded += 1;
        }

        if (draft.entries.length > MAX_ENTRIES) {
          draft.entries.sort((a, b) => b.occurredAt.localeCompare(a.occurredAt));
          draft.entries = draft.entries.slice(0, MAX_ENTRIES);
        }

        if (
          payload.latestCommitAt &&
          (!project.lastProgressAt || payload.latestCommitAt > project.lastProgressAt)
        ) {
          project.lastProgressAt = payload.latestCommitAt;
        }
        project.lastGitSyncAt = nowIso;
        project.updatedAt = nowIso;
        draft.lastSignalSyncAt = nowIso;
      },
      "signals.git",
      false,
    );

    return { commitsIndexed, entriesAdded };
  }

  applyStarcodeSyncResult(
    projectId: string,
    payload: {
      milestones: readonly {
        externalRef: string;
        title: string;
        status: MoonMilestoneStatus;
        completedAt?: string;
      }[];
      entries: readonly {
        dedupeKey: string;
        kind: MoonEntryKind;
        title: string;
        detail?: string;
        evidence?: string;
        occurredAt: string;
      }[];
    },
  ): { milestonesSynced: number; entriesAdded: number } {
    const nowIso = this.now().toISOString();
    const todayKey = toDateKey(nowIso);
    let milestonesSynced = 0;
    let entriesAdded = 0;

    this.commit(
      (draft) => {
        const project = draft.projects.find((p) => p.id === projectId);
        if (!project?.tracked || project.archived) return;

        for (const ms of payload.milestones) {
          const existing = draft.milestones.find(
            (m) => m.projectId === project.id && m.externalRef === ms.externalRef,
          );
          if (existing) {
            if (existing.title !== ms.title || existing.status !== ms.status) {
              existing.title = ms.title.slice(0, 200);
              existing.status = ms.status;
              if (ms.status === "done") {
                existing.completedAt = existing.completedAt ?? ms.completedAt ?? nowIso;
              } else {
                existing.completedAt = undefined;
              }
              existing.updatedAt = nowIso;
              milestonesSynced += 1;
            }
          } else if (draft.milestones.length < MAX_MILESTONES) {
            const count = draft.milestones.filter((m) => m.projectId === project.id).length;
            draft.milestones.push({
              id: `ms_${randomUUID().slice(0, 12)}`,
              projectId: project.id,
              title: ms.title.slice(0, 200),
              status: ms.status,
              externalRef: ms.externalRef,
              ...(ms.status === "done" ? { completedAt: ms.completedAt ?? nowIso } : {}),
              order: count,
              createdAt: nowIso,
              updatedAt: nowIso,
            });
            milestonesSynced += 1;
          }
        }

        if (project.progressMode === "milestones") {
          const pMilestones = draft.milestones.filter((m) => m.projectId === project.id);
          if (pMilestones.length > 0) {
            const doneCount = pMilestones.filter((m) => m.status === "done").length;
            const nextProgress = clampProgress((doneCount / pMilestones.length) * 100);
            if (nextProgress !== project.progress) {
              project.progress = nextProgress;
              project.phase = suggestPhaseForProgress(nextProgress, project.phase);
              this.upsertSnapshotInDraft(draft, {
                date: todayKey,
                projectId: project.id,
                progress: project.progress,
                phase: project.phase,
                note: "Starcode 任务进度同步",
              });
            }
          }
        }

        for (const item of payload.entries) {
          if (draft.dismissedDedupeKeys.includes(item.dedupeKey)) continue;
          if (draft.entries.some((e) => e.dedupeKey === item.dedupeKey)) continue;
          draft.entries.push({
            id: `ent_${randomUUID().slice(0, 12)}`,
            projectId: project.id,
            kind: item.kind,
            title: item.title.slice(0, 240),
            ...(item.detail ? { detail: item.detail.slice(0, 2000) } : {}),
            source: "starcode",
            dedupeKey: item.dedupeKey,
            ...(item.evidence ? { evidence: item.evidence.slice(0, 400) } : {}),
            occurredAt: item.occurredAt,
            createdAt: nowIso,
          });
          entriesAdded += 1;
          if (!project.lastProgressAt || item.occurredAt > project.lastProgressAt) {
            project.lastProgressAt = item.occurredAt;
          }
        }

        project.lastStarcodeSyncAt = nowIso;
        project.updatedAt = nowIso;
        draft.lastSignalSyncAt = nowIso;
      },
      "signals.starcode",
      false,
    );

    return { milestonesSynced, entriesAdded };
  }

  markReminderSent(projectIds: readonly string[]): void {
    if (projectIds.length === 0) return;
    const nowIso = this.now().toISOString();
    this.commit(
      (draft) => {
        for (const id of projectIds) {
          draft.lastRemindedAtByProject[id] = nowIso;
        }
      },
      "reminder.sent",
      false,
    );
  }

  exportBackup(horizon: MoonHorizon = "90d"): {
    exportedAt: string;
    json: string;
    markdown: string;
  } {
    this.syncFromDiskIfChanged();
    const nowDate = this.now();
    const exportedAt = nowDate.toISOString();
    const json = JSON.stringify(this.data, null, 2);
    const tracked = this.data.projects.filter(p => p.tracked && !p.archived);
    const ids = new Set(tracked.map(p => p.id));
    const markdown = buildMarkdownReport(
      tracked,
      this.data.milestones,
      this.data.entries.filter(e => ids.has(e.projectId)),
      horizon,
      nowDate.getTime(),
    );
    return { exportedAt, json, markdown };
  }

  importBackup(
    rawJson: string,
    mode: "merge" | "replace" = "merge",
  ): {
    importedProjects: number;
    importedEntries: number;
    importedMilestones: number;
    state: MoonStateSnapshot;
  } {
    let parsedRaw: unknown;
    try {
      parsedRaw = JSON.parse(rawJson);
    } catch {
      throw new Error("备份内容不是合法的 JSON 格式");
    }
    const incoming = MoonPersistedDataSchema.parse(parsedRaw);
    let importedProjects = 0;
    let importedEntries = 0;
    let importedMilestones = 0;

    this.commit((draft) => {
      if (mode === "replace") {
        draft.projects = incoming.projects.slice(0, MAX_PROJECTS);
        draft.milestones = incoming.milestones.slice(0, MAX_MILESTONES);
        draft.entries = incoming.entries.slice(0, MAX_ENTRIES);
        draft.proposals = incoming.proposals.slice(-MAX_PROPOSALS);
        draft.snapshots = incoming.snapshots.slice(-MAX_SNAPSHOTS);
        draft.pulses = incoming.pulses;
        draft.dismissedDedupeKeys = incoming.dismissedDedupeKeys.slice(-MAX_DISMISSED_KEYS);
        importedProjects = draft.projects.length;
        importedMilestones = draft.milestones.length;
        importedEntries = draft.entries.length;
        return;
      }

      const projMap = new Map(draft.projects.map((p) => [p.id, p]));
      for (const p of incoming.projects) {
        const cur = projMap.get(p.id);
        if (!cur || p.updatedAt > cur.updatedAt) {
          projMap.set(p.id, cur ? { ...p, tracked: cur.tracked } : p);
          importedProjects += 1;
        }
      }
      draft.projects = Array.from(projMap.values()).slice(0, MAX_PROJECTS);

      const msMap = new Map(draft.milestones.map((m) => [m.id, m]));
      for (const m of incoming.milestones) {
        const cur = msMap.get(m.id);
        if (!cur || m.updatedAt > cur.updatedAt) {
          msMap.set(m.id, m);
          importedMilestones += 1;
        }
      }
      draft.milestones = Array.from(msMap.values()).slice(0, MAX_MILESTONES);

      const entryMap = new Map(draft.entries.map((e) => [e.id, e]));
      for (const e of incoming.entries) {
        if (!entryMap.has(e.id)) {
          entryMap.set(e.id, e);
          importedEntries += 1;
        }
      }
      draft.entries = Array.from(entryMap.values())
        .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt))
        .slice(0, MAX_ENTRIES);

      const snapMap = new Map(draft.snapshots.map((s) => [`${s.projectId}:${s.date}`, s]));
      for (const s of incoming.snapshots) {
        snapMap.set(`${s.projectId}:${s.date}`, s);
      }
      draft.snapshots = Array.from(snapMap.values()).slice(-MAX_SNAPSHOTS);

      const pulseMap = new Map(draft.pulses.map((p) => [`${p.projectId}:${p.date}`, p]));
      for (const p of incoming.pulses) {
        const key = `${p.projectId}:${p.date}`;
        const cur = pulseMap.get(key);
        if (!cur) {
          pulseMap.set(key, p);
        } else {
          pulseMap.set(key, {
            ...cur,
            turns: Math.max(cur.turns, p.turns),
            workspacesCreated: Math.max(cur.workspacesCreated, p.workspacesCreated),
            commits: Math.max(cur.commits ?? 0, p.commits ?? 0),
          });
        }
      }
      draft.pulses = Array.from(pulseMap.values());
    }, "backup.import");

    return {
      importedProjects,
      importedEntries,
      importedMilestones,
      state: this.snapshot(),
    };
  }

  private findProjectInDraft(
    draft: MoonPersistedData,
    match: {
      projectId?: string | null;
      paseoProjectId?: string | null;
      rootPath?: string | null;
      name?: string | null;
    },
  ): MoonProject | undefined {
    if (match.projectId) {
      const byId = draft.projects.find((p) => p.id === match.projectId);
      if (byId) return byId;
    }
    if (match.paseoProjectId) {
      const byPaseo = draft.projects.find((p) => p.paseoProjectId === match.paseoProjectId);
      if (byPaseo) return byPaseo;
    }
    const normPath = normalizePathKey(match.rootPath);
    if (normPath) {
      const exactPath = draft.projects.find((p) => normalizePathKey(p.rootPath) === normPath);
      if (exactPath) return exactPath;
      const parentPath = draft.projects.filter((p) => {
        const pKey = normalizePathKey(p.rootPath);
        return Boolean(pKey && normPath.startsWith(`${pKey}/`));
      }).sort((a, b) => (b.rootPath?.length ?? 0) - (a.rootPath?.length ?? 0))[0];
      if (parentPath) return parentPath;
    }
    if (match.name?.trim()) {
      const needle = match.name.trim().toLowerCase();
      return draft.projects.find((p) => p.name.trim().toLowerCase() === needle);
    }
    return undefined;
  }

  private upsertSnapshotInDraft(draft: MoonPersistedData, snap: MoonSnapshot): void {
    const idx = draft.snapshots.findIndex(
      (s) => s.projectId === snap.projectId && s.date === snap.date,
    );
    if (idx >= 0) {
      draft.snapshots[idx] = {
        ...draft.snapshots[idx]!,
        progress: snap.progress,
        phase: snap.phase,
        ...(snap.note ? { note: snap.note } : {}),
      };
    } else {
      draft.snapshots.push(snap);
      if (draft.snapshots.length > MAX_SNAPSHOTS) {
        draft.snapshots = draft.snapshots.slice(-MAX_SNAPSHOTS);
      }
    }
  }

  private commit(
    mutate: (draft: MoonPersistedData) => void,
    reason: string,
    requirePersistence = true,
  ): void {
    if (this.disposed) return;
    // Always absorb external writes before mutating so CLI/MCP/daemon never clobber each other.
    this.syncFromDiskIfChanged();
    const draft: MoonPersistedData = {
      ...this.data,
      schemaVersion: MOONPHASE_SCHEMA_VERSION,
      seq: this.data.seq + 1,
      lastRemindedAtByProject: { ...this.data.lastRemindedAtByProject },
      dismissedDedupeKeys: this.data.dismissedDedupeKeys.slice(),
      projects: this.data.projects.map((p) => ({ ...p })),
      milestones: this.data.milestones.map((m) => ({ ...m })),
      entries: this.data.entries.map((e) => ({ ...e })),
      proposals: this.data.proposals.map((p) => ({ ...p })),
      snapshots: this.data.snapshots.map((s) => ({ ...s })),
      pulses: this.data.pulses.map((p) => ({ ...p })),
    };
    mutate(draft);
    this.writeDisk(draft, requirePersistence);
    this.data = draft;
    const event: MoonStreamEvent = { type: "updated", seq: draft.seq, reason };
    for (const listener of this.listeners) {
      listener(event);
    }
  }

  private writeDisk(draft: MoonPersistedData, requirePersistence: boolean): void {
    const tmp = `${this.path}.${randomUUID()}.tmp`;
    try {
      mkdirSync(dirname(this.path), { recursive: true, mode: 0o700 });
      writeFileSync(tmp, JSON.stringify(draft, null, 2), { mode: 0o600, flag: "wx" });
      replaceAtomicFile(tmp, this.path);
      this.lastDiskStamp = this.readDiskStamp();
      this.storageError = null;
    } catch (err) {
      const msg = errorText(err);
      this.storageError = `进度数据写入失败：${msg}`;
      console.warn("[paseo-moonphase] persist failed:", msg);
      if (requirePersistence) {
        throw new Error(this.storageError, { cause: err });
      }
    } finally {
      try {
        rmSync(tmp, { force: true });
      } catch {
        // Ignore cleanup failure for non-existent temp file.
      }
    }
  }
}
