/// <reference types="node" />
import { execFile } from "node:child_process";
import type { MoonEntryKind, MoonProject } from "../shared/contracts";
import { gitCommand, gitScope } from "./git-scope.mjs";
import { toDateKey } from "../shared/moonphase";

const GIT_TIMEOUT_MS = 5_000;
const MAX_COMMITS = 160;
const RELEASE_TAG_RE = /^(?:v?\d+\.\d+(?:\.\d+)?(?:-[A-Za-z0-9.]+)?|release[-_/].+)$/i;
const SIGNAL_SUBJECT_RE =
  /^(?:feat|fix|refactor|perf|release|milestone|ship)(?:\([^)]+\))?[!:]|\b(?:implement|ship|release|complete|migrate|overhaul)\b|完成|实现|交付|上线|发布|重构|修复/i;

export interface GitScanResult {
  readonly dailyCommits: ReadonlyMap<string, number>;
  readonly latestCommitAt: string | null;
  readonly entries: readonly {
    readonly dedupeKey: string;
    readonly kind: MoonEntryKind;
    readonly title: string;
    readonly detail?: string;
    readonly evidence?: string;
    readonly occurredAt: string;
  }[];
}

function runGit(cwd: string, args: readonly string[]): Promise<string | null> {
  const command = gitCommand(cwd, args);
  return new Promise((resolve) => {
    execFile(
      command.file,
      command.args,
      {
        cwd: command.cwd,
        timeout: GIT_TIMEOUT_MS,
        maxBuffer: 2 * 1024 * 1024,
        windowsHide: true,
      },
      (err, stdout) => {
        if (err) {
          resolve(null);
          return;
        }
        resolve(String(stdout ?? ""));
      },
    );
  });
}

function isTrivialCommit(subject: string): boolean {
  const s = subject.trim().toLowerCase();
  if (!s) return true;
  if (/^(?:wip|tmp|temp|merge |revert |initial commit$|bump |chore: ?format)/i.test(s)) {
    return true;
  }
  return s.length < 4;
}

export async function scanGitSignals(
  projectId: string,
  rootPath: string,
  days = 180,
  projects: readonly MoonProject[] = [],
): Promise<GitScanResult | null> {
  const scope = gitScope(rootPath, projects);
  if (!scope) return null;

  const sinceArg = `--since=${Math.max(7, Math.min(365, Math.round(days)))}.days.ago`;
  const logOutput = await runGit(rootPath, [
    "log",
    "--no-merges",
    sinceArg,
    `--max-count=${MAX_COMMITS}`,
    "--date=iso-strict",
    "--format=%H%x1f%aI%x1f%s",
    ...scope.pathspec,
  ]);
  if (logOutput === null) return null;

  const dailyCommits = new Map<string, number>();
  const commitsByDay = new Map<
    string,
    { hash: string; iso: string; subject: string }[]
  >();
  let latestCommitAt: string | null = null;

  for (const rawLine of logOutput.split(/\r?\n/)) {
    if (!rawLine.trim()) continue;
    const [hash, iso, ...rest] = rawLine.split("\x1f");
    const subject = rest.join(" ").trim();
    if (!hash || !iso || !Number.isFinite(Date.parse(iso))) continue;
    const normalizedIso = new Date(Date.parse(iso)).toISOString();
    if (!isTrivialCommit(subject) && (!latestCommitAt || normalizedIso > latestCommitAt)) {
      latestCommitAt = normalizedIso;
    }
    const dayKey = toDateKey(normalizedIso);
    dailyCommits.set(dayKey, (dailyCommits.get(dayKey) ?? 0) + 1);
    const list = commitsByDay.get(dayKey) ?? [];
    list.push({ hash, iso: normalizedIso, subject });
    commitsByDay.set(dayKey, list);
  }

  const entries: {
    dedupeKey: string;
    kind: MoonEntryKind;
    title: string;
    detail?: string;
    evidence?: string;
    occurredAt: string;
  }[] = [];

  // 1. Release / version tags become milestone entries (deduplicated by tag name).
  const tagsOutput = scope.ownsRepo && await runGit(rootPath, [
    "for-each-ref",
    "--sort=-creatordate",
    "--count=20",
    "--format=%(refname:short)%09%(creatordate:iso-strict)%09%(subject)",
    "refs/tags",
  ]);
  if (tagsOutput) {
    for (const line of tagsOutput.split(/\r?\n/)) {
      if (!line.trim()) continue;
      const [tag, iso, ...subjParts] = line.split("\t");
      const subject = subjParts.join(" ").trim();
      if (!tag || !RELEASE_TAG_RE.test(tag)) continue;
      const occurredAt =
        iso && Number.isFinite(Date.parse(iso))
          ? new Date(Date.parse(iso)).toISOString()
          : latestCommitAt;
      if (!occurredAt) continue;
      entries.push({
        dedupeKey: `git:tag:${projectId}:${tag}`,
        kind: "milestone",
        title: subject ? `版本里程碑 ${tag}：${subject}` : `版本里程碑 ${tag}`,
        evidence: `git tag ${tag}`,
        occurredAt,
      });
    }
  }

  // 2. Daily commit digests for high-signal days (at most 1 concise entry per active day).
  const sortedDays = Array.from(commitsByDay.keys()).sort((a, b) => b.localeCompare(a));
  for (const dayKey of sortedDays.slice(0, 45)) {
    const dayItems = commitsByDay.get(dayKey) ?? [];
    const meaningful = dayItems.filter((c) => !isTrivialCommit(c.subject));
    if (meaningful.length === 0) continue;
    const hasHighSignal =
      meaningful.length >= 2 || meaningful.some((c) => SIGNAL_SUBJECT_RE.test(c.subject));
    if (!hasHighSignal) continue;

    const lead = meaningful[0]!;
    const title =
      meaningful.length === 1
        ? `代码提交：${lead.subject}`
        : `代码推进（${meaningful.length} 次提交）：${lead.subject}`;
    const detail =
      meaningful.length > 1
        ? meaningful
            .slice(0, 6)
            .map((c) => `- ${c.hash.slice(0, 7)} ${c.subject}`)
            .join("\n")
        : undefined;
    entries.push({
      dedupeKey: `git:day:${projectId}:${dayKey}`,
      kind: "checkpoint",
      title: title.slice(0, 240),
      ...(detail ? { detail } : {}),
      evidence: `${dayItems.length} commits (${lead.hash.slice(0, 7)})`,
      occurredAt: lead.iso,
    });
  }

  return {
    dailyCommits,
    latestCommitAt,
    entries,
  };
}
