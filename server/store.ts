/// <reference types="node" />
import { randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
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
    projects: [],
    milestones: [],
    entries: [],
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
  readonly workspaceId?: string;
  readonly occurredAt?: string;
}

export interface UpsertMilestoneInput {
  readonly id?: string;
  readonly projectId: string;
  readonly title: string;
  readonly status?: MoonMilestoneStatus;
  readonly targetDate?: string | null;
  readonly logOnComplete?: boolean;
}

type Subscriber = (event: MoonStreamEvent) => void;

export class MoonphaseStore {
  private data: MoonPersistedData;
  private readonly listeners = new Set<Subscriber>();
  private disposed = false;
  storageError: string | null = null;

  constructor(
    readonly path: string = defaultMoonphaseStorePath(),
    private readonly now: () => Date = () => new Date(),
  ) {
    try {
      const raw = readFileSync(this.path, "utf8");
      this.data = MoonPersistedDataSchema.parse(JSON.parse(raw));
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code;
      if (code === "ENOENT") {
        this.data = emptyPersistedData();
      } else {
        const msg = errorText(err);
        this.storageError = `进度数据读取失败，已备份原文件并重置：${msg}`;
        console.warn("[paseo-moonphase] state load failed, backing up:", msg);
        try {
          const backup = `${this.path}.corrupt.${Date.now()}.bak`;
          renameSync(this.path, backup);
        } catch {
          // Ignore backup error if path is unreadable.
        }
        this.data = emptyPersistedData();
      }
    }
  }

  snapshot(): MoonStateSnapshot {
    return {
      ...this.data,
      projects: this.data.projects.slice(),
      milestones: this.data.milestones.slice(),
      entries: this.data.entries.slice(),
      snapshots: this.data.snapshots.slice(),
      pulses: this.data.pulses.slice(),
      storagePath: this.path,
      storageError: this.storageError,
    };
  }

  dispose(): void {
    this.disposed = true;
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
    if (match.projectId) {
      const byId = this.data.projects.find((p) => p.id === match.projectId);
      if (byId) return byId;
    }
    if (match.paseoProjectId) {
      const byPaseo = this.data.projects.find((p) => p.paseoProjectId === match.paseoProjectId);
      if (byPaseo) return byPaseo;
    }
    const normPath = normalizePathKey(match.rootPath);
    if (normPath) {
      const exactPath = this.data.projects.find((p) => normalizePathKey(p.rootPath) === normPath);
      if (exactPath) return exactPath;
      // Match nested worktree / subdirectory path against tracked project rootPath.
      const parentPath = this.data.projects.find((p) => {
        const pKey = normalizePathKey(p.rootPath);
        return Boolean(pKey && normPath.startsWith(`${pKey}/`));
      });
      if (parentPath) return parentPath;
    }
    if (match.name?.trim()) {
      const target = match.name.trim().toLowerCase();
      const byName = this.data.projects.find((p) => p.name.trim().toLowerCase() === target);
      if (byName) return byName;
    }
    return undefined;
  }

  syncProjects(discovered: readonly DiscoveredPaseoProject[]): {
    addedCount: number;
    linkedCount: number;
    totalDiscovered: number;
    state: MoonStateSnapshot;
  } {
    const nowIso = this.now().toISOString();
    const todayKey = toDateKey(nowIso);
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
          progressMode: "manual",
          summary: "",
          archived: false,
          createdAt: nowIso,
          updatedAt: nowIso,
          lastProgressAt: null,
        };
        draft.projects.push(project);
        this.upsertSnapshotInDraft(draft, {
          date: todayKey,
          projectId: project.id,
          progress: 0,
          phase: "new_moon",
        });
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
          archived: input.archived !== undefined ? input.archived : prev.archived,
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
        const initialPhase =
          input.phase ?? suggestPhaseForProgress(initialProgress);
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

  deleteProject(projectId: string): { deleted: boolean; state: MoonStateSnapshot } {
    let deleted = false;
    this.commit((draft) => {
      const before = draft.projects.length;
      draft.projects = draft.projects.filter((p) => p.id !== projectId);
      deleted = draft.projects.length < before;
      if (deleted) {
        draft.milestones = draft.milestones.filter((m) => m.projectId !== projectId);
        draft.entries = draft.entries.filter((e) => e.projectId !== projectId);
        draft.snapshots = draft.snapshots.filter((s) => s.projectId !== projectId);
        draft.pulses = draft.pulses.filter((p) => p.projectId !== projectId);
      }
    }, "project.delete");
    return { deleted, state: this.snapshot() };
  }

  logProgress(input: LogProgressInput): {
    entry: MoonProgressEntry;
    project: MoonProject;
    state: MoonStateSnapshot;
  } {
    const cleanTitle = input.title.trim();
    if (!cleanTitle) {
      throw new Error("进展内容不能为空");
    }
    const nowIso = this.now().toISOString();
    const occurredAt =
      input.occurredAt && Number.isFinite(Date.parse(input.occurredAt))
        ? new Date(Date.parse(input.occurredAt)).toISOString()
        : nowIso;
    const occurredDateKey = toDateKey(occurredAt);

    let savedEntry!: MoonProgressEntry;
    let savedProject!: MoonProject;

    this.commit((draft) => {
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
        kind: input.kind ?? (nextPhase !== prevPhase && input.progressAfter === undefined ? "phase_change" : "checkpoint"),
        title: cleanTitle.slice(0, 240),
        ...(input.detail?.trim() ? { detail: input.detail.trim().slice(0, 2000) } : {}),
        ...(input.progressAfter !== undefined ? { progressAfter: nextProgress } : {}),
        ...(progressDelta !== undefined && progressDelta !== 0 ? { progressDelta } : {}),
        ...(nextPhase !== prevPhase ? { phaseBefore: prevPhase, phaseAfter: nextPhase } : {}),
        source: input.source ?? "manual",
        ...(input.workspaceId ? { workspaceId: input.workspaceId } : {}),
        occurredAt,
        createdAt: nowIso,
      };

      draft.entries.push(entry);
      if (draft.entries.length > MAX_ENTRIES) {
        draft.entries.sort((a, b) => b.occurredAt.localeCompare(a.occurredAt));
        draft.entries = draft.entries.slice(0, MAX_ENTRIES);
      }

      project.progress = nextProgress;
      project.phase = nextPhase;
      if (input.progressAfter !== undefined) {
        project.progressMode = "manual";
      }
      project.updatedAt = nowIso;
      if (!project.lastProgressAt || occurredAt >= project.lastProgressAt) {
        project.lastProgressAt = occurredAt;
      }

      this.upsertSnapshotInDraft(draft, {
        date: occurredDateKey,
        projectId: project.id,
        progress: nextProgress,
        phase: nextPhase,
        note: cleanTitle.slice(0, 200),
      });

      savedEntry = entry;
      savedProject = { ...project };
    }, "progress.log");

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

      const idx = input.id ? draft.milestones.findIndex((m) => m.id === input.id) : -1;
      let becameDone = false;
      if (idx >= 0) {
        const prev = draft.milestones[idx]!;
        const nextStatus: MoonMilestoneStatus = input.status ?? prev.status;
        becameDone = prev.status !== "done" && nextStatus === "done";
        const updated: MoonMilestone = {
          ...prev,
          title: cleanTitle.slice(0, 200),
          status: nextStatus,
          ...(input.targetDate === null
            ? { targetDate: undefined }
            : input.targetDate !== undefined
              ? { targetDate: input.targetDate }
              : {}),
          completedAt:
            nextStatus === "done" ? prev.completedAt ?? nowIso : undefined,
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
    if (!project || project.archived) return false;

    const nowIso = occurredAtIso ?? this.now().toISOString();
    const dateKey = toDateKey(nowIso);
    const cutoffKey = addUtcDays(dateKey, -PULSE_RETENTION_DAYS);

    this.commit((draft) => {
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
        };
        draft.pulses.push(created);
      }
      draft.pulses = draft.pulses.filter((p) => p.date >= cutoffKey);
    }, "pulse.recorded", false);

    return true;
  }

  exportBackup(horizon: MoonHorizon = "90d"): {
    exportedAt: string;
    json: string;
    markdown: string;
  } {
    const nowDate = this.now();
    const exportedAt = nowDate.toISOString();
    const json = JSON.stringify(this.data, null, 2);
    const markdown = buildMarkdownReport(
      this.data.projects,
      this.data.milestones,
      this.data.entries,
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
        draft.snapshots = incoming.snapshots.slice(-MAX_SNAPSHOTS);
        draft.pulses = incoming.pulses;
        importedProjects = draft.projects.length;
        importedMilestones = draft.milestones.length;
        importedEntries = draft.entries.length;
        return;
      }

      const projMap = new Map(draft.projects.map((p) => [p.id, p]));
      for (const p of incoming.projects) {
        const cur = projMap.get(p.id);
        if (!cur || p.updatedAt > cur.updatedAt) {
          projMap.set(p.id, p);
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
      const parentPath = draft.projects.find((p) => {
        const pKey = normalizePathKey(p.rootPath);
        return Boolean(pKey && normPath.startsWith(`${pKey}/`));
      });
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
    const draft: MoonPersistedData = {
      ...this.data,
      seq: this.data.seq + 1,
      projects: this.data.projects.map((p) => ({ ...p })),
      milestones: this.data.milestones.map((m) => ({ ...m })),
      entries: this.data.entries.map((e) => ({ ...e })),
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
