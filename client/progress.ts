import type { MoonProgressEntry, MoonProject, MoonStateSnapshot } from "../shared/contracts";
import { normalizePathKey, suggestPhaseForProgress } from "../shared/moonphase";
import { preferNested, projectAtPath } from "../shared/project-routing.mjs";

function matchWorkspace(
  projects: MoonProject[],
  workspace: { projectId?: string | null; directory?: string; projectRootPath?: string | null },
) {
  const byId = workspace.projectId && projects.find(p => p.paseoProjectId === workspace.projectId);
  const local = projectAtPath(projects, workspace.directory);
  if (byId) return preferNested(byId, local);
  const path = normalizePathKey(workspace.projectRootPath || workspace.directory);
  if (workspace.projectId && workspace.projectRootPath) {
    const exact = projects.find(p => path && path === normalizePathKey(p.rootPath));
    return exact && preferNested(exact, local);
  }
  return local ?? projectAtPath(projects, path);
}

export function workspaceProject(...args: Parameters<typeof matchWorkspace>) {
  const project = matchWorkspace(...args);
  return project?.tracked && !project.archived ? project : undefined;
}

export function projectProgress(state: MoonStateSnapshot, project: MoonProject) {
  const steps = state.milestones.filter(m => m.projectId === project.id).sort((a,b) => a.order - b.order);
  const entries = state.entries.filter(e => e.projectId === project.id)
    .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt) || b.createdAt.localeCompare(a.createdAt));
  const latest = entries[0];
  const done = steps.filter(m => m.status === "done").length;
  const next = steps.find(m => m.status === "in_progress") ?? steps.find(m => m.status === "planned");
  // A newly discovered project has a placeholder zero, even after activity is detected.
  const explicit = project.progress > 0 || entries.some(e => e.progressAfter !== undefined && !e.milestoneId);
  const bySteps = steps.length > 0 && (project.progressMode === "milestones" || !explicit);
  const percent = bySteps ? Math.round(done / steps.length * 100) : explicit ? project.progress : null;
  const distribution = bySteps && /本地分发\s*\d+\/\d+/.test(project.summary);
  const date = [project.lastProgressAt, latest?.occurredAt, ...steps.map(m => m.completedAt)]
    .filter((d): d is string => !!d).sort().at(-1);
  const status: keyof typeof groups = project.phase === "waning" ? "paused"
    : latest?.kind === "blocker" ? "blocked"
    : percent === 100 ? "done"
    : percent !== null ? "active"
    : date ? "updated" : "unknown";
  const phase = percent === null ? project.phase : suggestPhaseForProgress(percent, project.phase);
  return { project, steps, entries, latest, done, next, percent, distribution, date, status, phase };
}
export type Progress = ReturnType<typeof projectProgress>;

export const groups = {
  blocked: ["遇到困难", "Blocked"],
  active: ["进行中", "In progress"],
  updated: ["有动态", "Activity"],
  done: ["计划已完成", "Plan complete"],
  paused: ["已暂停", "Paused"],
  unknown: ["暂无记录", "No updates"],
} as const;

export type ProjectBucket = "active" | "completed";
export type ProjectSortKey = "recent" | "progress" | "name";
export type SortDirection = "asc" | "desc";

export function isProjectCompleted(item: Progress): boolean {
  if (item.status === "done") return true;
  return (
    item.percent === null &&
    item.phase === "full_moon" &&
    item.status !== "blocked" &&
    item.status !== "paused"
  );
}

export function projectBucket(item: Progress): ProjectBucket {
  return isProjectCompleted(item) ? "completed" : "active";
}

export function defaultSortDirection(key: ProjectSortKey): SortDirection {
  return key === "name" ? "asc" : "desc";
}

function compareNames(a: Progress, b: Progress, zh: boolean): number {
  return a.project.name.localeCompare(b.project.name, zh ? "zh-Hans-CN" : "en", {
    numeric: true,
    sensitivity: "base",
  });
}

function compareDates(a: Progress, b: Progress, dir: SortDirection): number {
  const ad = a.date ?? "";
  const bd = b.date ?? "";
  if (!ad && !bd) return 0;
  if (!ad) return 1;
  if (!bd) return -1;
  return dir === "desc" ? bd.localeCompare(ad) : ad.localeCompare(bd);
}

export function sortProjects(
  items: readonly Progress[],
  key: ProjectSortKey,
  dir: SortDirection,
  zh: boolean,
): Progress[] {
  return items.slice().sort((a, b) => {
    if (key === "progress") {
      const ap = a.percent;
      const bp = b.percent;
      if (ap === null && bp === null) {
        return compareDates(a, b, "desc") || compareNames(a, b, zh);
      }
      if (ap === null) return 1;
      if (bp === null) return -1;
      const diff = dir === "desc" ? bp - ap : ap - bp;
      return diff || compareDates(a, b, "desc") || compareNames(a, b, zh);
    }
    if (key === "name") {
      const cmp = compareNames(a, b, zh);
      return (dir === "asc" ? cmp : -cmp) || compareDates(a, b, "desc");
    }
    return compareDates(a, b, dir) || compareNames(a, b, zh);
  });
}

export function shortDate(iso: string | undefined, zh: boolean, now: Date) {
  if (!iso) return "";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "";
  if (d.toDateString() === now.toDateString()) return zh ? "今天" : "Today";
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (d.toDateString() === yesterday.toDateString()) return zh ? "昨天" : "Yesterday";
  return d.toLocaleDateString(zh ? "zh-CN" : "en-US", {
    month: "short", day: "numeric", year: d.getFullYear() === now.getFullYear() ? undefined : "numeric",
  });
}

const genericGitUpdate = "项目有新改动";

export function projectRowSummary({ project, latest, status }: Progress, zh: boolean, statusLabel: string) {
  const summary = latest ? readableUpdate(latest, zh) : project.summary.trim();
  if (!statusLabel) return summary;
  if (status === "updated" && summary === genericGitUpdate) return "";

  if (summary === statusLabel) return "";
  // A status-prefixed title can still contain a useful reason.
  if (summary.startsWith(statusLabel)) {
    const reason = /^\s*[:：]\s*(.*)$/s.exec(summary.slice(statusLabel.length));
    if (reason) return reason[1];
  }
  return summary;
}

export function readableUpdate(entry: MoonProgressEntry, zh: boolean) {
  const title = entry.title.trim();
  if (entry.source === "git") {
    const version = /^版本里程碑\s+([^：\s]+)/.exec(title)?.[1];
    if (version) return (zh ? "新增版本 " : "New version ") + version;
    const subject = title.replace(/^代码(?:提交|推进（.*?）)：/, "").trim();
    if (zh && !/[\u4e00-\u9fff]/.test(subject)) {
      if (/^fix\b/i.test(subject)) return "修复了问题";
      if (/^feat\b/i.test(subject)) return "新增了功能";
      if (/^perf\b/i.test(subject)) return "改进了运行表现";
      return genericGitUpdate;
    }
    return subject.replace(/^[a-z]+(?:\([^)]+\))?!?:\s*/i, "");
  }
  // Older summaries have a project and distribution prefix before the actual outcome.
  const outcome = title.replace(/^完成里程碑：/, "").replace(/^[^｜]+ · [^｜]+｜/, "")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1").replace(/[*`]/g, "");
  return readableStep(outcome, zh);
}

export function readableStep(title: string, zh: boolean) {
  if (!zh) return title;
  return title
    .replace(/包清单版本及归档大小、SHA-256 核验通过/, "版本和文件完整性已核对")
    .replace(/\S+\.zip 摘要匹配/g, "压缩包已核对无误")
    .replace(/SHA-256/g, "文件完整性")
    .replace(/源码对应/g, "源文件对应")
    .replace(/Windows x64/g, "Windows 64 位")
    .replace(/已核对\s*(?:\d+ 个)?归档及目录签名/, "已核对文件和目录签名")
    .replace(/运行时幂等/g, "重复操作检查")
    .replace(/GUI IPC/g, "界面通信")
    .replace(/\bCLI\b/g, "命令行")
    .replace(/后端回归|回归 /g, "复测 ")
    .replace(/经 FFprobe 确认 H\.264 与 AAC/g, "已核对画面和声音格式")
    .replace(/断言/g, "检查")
    .replace(/变异检查/g, "异常测试")
    .replace(/^核实 .+ 进入本地签名目录$/, "确认是否已收录到本地目录")
    .replace(/^核实 .+ 独立分发包$/, "确认是否已有独立下载包");
}
