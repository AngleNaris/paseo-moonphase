/// <reference types="node" />
import type { MoonStateSnapshot } from "../shared/contracts";
import { scanGitSignals } from "./git-scanner";
import { scanStarcodeSignals } from "./starcode-scanner";
import type { MoonphaseStore } from "./store";

export interface SignalSyncOptions {
  readonly projectId?: string;
  readonly projectIds?: ReadonlySet<string>;
  readonly includeGit?: boolean;
  readonly includeStarcode?: boolean;
  readonly gitDays?: number;
}

export interface SignalSyncSummary {
  readonly projectsScanned: number;
  readonly gitCommitsIndexed: number;
  readonly gitEntriesAdded: number;
  readonly starcodeMilestonesSynced: number;
  readonly starcodeEntriesAdded: number;
  readonly state: MoonStateSnapshot;
}

export async function syncProjectSignals(
  store: MoonphaseStore,
  options: SignalSyncOptions = {},
): Promise<SignalSyncSummary> {
  const includeGit = options.includeGit !== false;
  const includeStarcode = options.includeStarcode !== false;
  const gitDays = options.gitDays ?? 180;

  const snap = store.snapshot();
  const targets = snap.projects.filter(
    (p) =>
      p.tracked && !p.archived &&
      Boolean(p.rootPath?.trim()) &&
      (!options.projectIds || options.projectIds.has(p.id)) &&
      (!options.projectId || p.id === options.projectId),
  );

  let projectsScanned = 0;
  let gitCommitsIndexed = 0;
  let gitEntriesAdded = 0;
  let starcodeMilestonesSynced = 0;
  let starcodeEntriesAdded = 0;

  for (const project of targets) {
    const isCurrent = () => {
      const current = store.findProjectByMatch({ projectId: project.id });
      return current?.tracked && !current.archived && current.rootPath === project.rootPath;
    };
    if (!isCurrent()) continue;
    const rootPath = project.rootPath?.trim();
    if (!rootPath) continue;
    projectsScanned += 1;

    if (includeGit) {
      const gitRes = await scanGitSignals(project.id, rootPath, gitDays, snap.projects);
      if (gitRes && isCurrent()) {
        const applied = store.applyGitSyncResult(project.id, gitRes);
        gitCommitsIndexed += applied.commitsIndexed;
        gitEntriesAdded += applied.entriesAdded;
      }
    }

    if (includeStarcode && isCurrent()) {
      const scRes = scanStarcodeSignals(project.id, rootPath);
      if (scRes) {
        const applied = store.applyStarcodeSyncResult(project.id, scRes);
        starcodeMilestonesSynced += applied.milestonesSynced;
        starcodeEntriesAdded += applied.entriesAdded;
      }
    }
  }

  return {
    projectsScanned,
    gitCommitsIndexed,
    gitEntriesAdded,
    starcodeMilestonesSynced,
    starcodeEntriesAdded,
    state: store.snapshot(),
  };
}
