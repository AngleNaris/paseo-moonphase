import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";

const VALID_PHASES = new Set([
  "new_moon",
  "waxing_crescent",
  "first_quarter",
  "waxing_gibbous",
  "full_moon",
  "waning",
]);

const VALID_KINDS = new Set(["checkpoint", "milestone", "phase_change", "blocker", "decision"]);
const VALID_MS_STATUSES = new Set(["planned", "in_progress", "done"]);
const PHASE_LABELS = {
  new_moon: "新月 · 立项",
  waxing_crescent: "娥眉 · 搭建",
  first_quarter: "上弦 · 推进",
  waxing_gibbous: "盈凸 · 收口",
  full_moon: "满月 · 交付",
  waning: "休眠 · 搁置",
};

export function resolveStorePath(override) {
  if (override) return resolve(override);
  const paseoHome = resolve(process.env.PASEO_HOME?.trim() || join(homedir(), ".paseo"));
  const pluginId = (process.env.PASEO_PLUGIN_ID?.trim() || "paseo-moonphase").replace(
    /[^a-zA-Z0-9._-]/g,
    "_",
  );
  return join(paseoHome, "plugin-data", pluginId, "moonphase-store.json");
}

function clampProgress(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(100, Math.round(n)));
}

function suggestPhase(progress, current) {
  if (current === "waning") return "waning";
  const pct = clampProgress(progress);
  if (pct >= 100) return "full_moon";
  if (pct >= 71) return "waxing_gibbous";
  if (pct >= 41) return "first_quarter";
  if (pct >= 16) return "waxing_crescent";
  return "new_moon";
}

function toDateKey(input) {
  if (typeof input === "string" && /^\d{4}-\d{2}-\d{2}$/.test(input.trim())) {
    return input.trim();
  }
  const d = input instanceof Date ? input : new Date(input);
  if (!Number.isFinite(d.getTime())) return toDateKey(new Date());
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
}

function normalizePathKey(p) {
  return p ? String(p).trim().replace(/[\\/]+/g, "/").replace(/\/+$/, "").toLowerCase() : "";
}

function replaceAtomic(from, to) {
  for (let attempt = 0; ; attempt++) {
    try {
      renameSync(from, to);
      return;
    } catch (err) {
      if (
        process.platform !== "win32" ||
        attempt >= 3 ||
        !["EPERM", "EBUSY", "EACCES"].includes(err?.code ?? "")
      ) {
        throw err;
      }
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 8 * (attempt + 1));
    }
  }
}

export function loadStoreData(storePath) {
  const empty = {
    schemaVersion: 2,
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
  if (!existsSync(storePath)) return empty;
  const raw = JSON.parse(readFileSync(storePath, "utf8"));
  return {
    ...empty,
    ...raw,
    schemaVersion: 2,
    seq: Number(raw.seq ?? 0),
    projects: Array.isArray(raw.projects) ? raw.projects : [],
    milestones: Array.isArray(raw.milestones) ? raw.milestones : [],
    entries: Array.isArray(raw.entries) ? raw.entries : [],
    proposals: Array.isArray(raw.proposals) ? raw.proposals : [],
    snapshots: Array.isArray(raw.snapshots) ? raw.snapshots : [],
    pulses: Array.isArray(raw.pulses) ? raw.pulses : [],
    dismissedDedupeKeys: Array.isArray(raw.dismissedDedupeKeys) ? raw.dismissedDedupeKeys : [],
    lastRemindedAtByProject:
      raw.lastRemindedAtByProject && typeof raw.lastRemindedAtByProject === "object"
        ? raw.lastRemindedAtByProject
        : {},
  };
}

export function saveStoreData(storePath, data) {
  const next = { ...data, schemaVersion: 2, seq: Number(data.seq ?? 0) + 1 };
  const tmp = `${storePath}.${randomUUID()}.tmp`;
  mkdirSync(dirname(storePath), { recursive: true, mode: 0o700 });
  try {
    writeFileSync(tmp, JSON.stringify(next, null, 2), { mode: 0o600, flag: "wx" });
    replaceAtomic(tmp, storePath);
  } finally {
    try {
      rmSync(tmp, { force: true });
    } catch {
      // Ignore temp cleanup failure.
    }
  }
  return next;
}

export function findProject(data, match) {
  if (match.projectId) {
    const byId = data.projects.find((p) => p.id === match.projectId);
    if (byId) return byId;
  }
  if (match.paseoProjectId) {
    const byPaseo = data.projects.find((p) => p.paseoProjectId === match.paseoProjectId);
    if (byPaseo) return byPaseo;
  }
  const norm = normalizePathKey(match.rootPath);
  if (norm) {
    const exact = data.projects.find((p) => normalizePathKey(p.rootPath) === norm);
    if (exact) return exact;
    const nested = data.projects.find((p) => {
      const k = normalizePathKey(p.rootPath);
      return Boolean(k && norm.startsWith(`${k}/`));
    });
    if (nested) return nested;
  }
  if (match.projectName?.trim()) {
    const needle = match.projectName.trim().toLowerCase();
    return data.projects.find((p) => p.name.trim().toLowerCase() === needle);
  }
  return undefined;
}

function upsertSnapshot(data, snap) {
  const idx = data.snapshots.findIndex(
    (s) => s.projectId === snap.projectId && s.date === snap.date,
  );
  if (idx >= 0) {
    data.snapshots[idx] = { ...data.snapshots[idx], ...snap };
  } else {
    data.snapshots.push(snap);
  }
}

export function getProgressAction(storePath, args = {}) {
  const data = loadStoreData(storePath);
  const available = data.projects.filter(p => !p.archived);
  if (args.includeCandidates) {
    const projects = available.map(({ id, name, rootPath, tracked }) => ({ id, name, rootPath, tracked: tracked === true }));
    return { ok: true, projects, text: projects.map(p =>
      `[${p.tracked ? "tracked" : "untracked"}] ${p.name} (${p.id}) ${p.rootPath ?? ""}`
    ).join("\n") || "No available projects." };
  }
  const active = available.filter(p => p.tracked === true);
  const pending = data.proposals.filter((p) => p.status === "pending");
  const matched = args.includeAll
    ? null
    : findProject(data, {
        projectId: args.projectId ?? args.projectName,
        projectName: args.projectName,
        rootPath: args.rootPath,
      });

  if (matched) {
    const milestones = data.milestones
      .filter((m) => m.projectId === matched.id)
      .sort((a, b) => a.order - b.order);
    const entries = data.entries
      .filter((e) => e.projectId === matched.id)
      .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt))
      .slice(0, 10);
    const proposals = pending.filter((p) => p.projectId === matched.id);
    return {
      ok: true,
      project: matched,
      milestones,
      recentEntries: entries,
      pendingProposals: proposals,
      text: [
        `Project: ${matched.name} (${matched.id})`,
        `Tracking: ${matched.archived ? 'archived' : matched.tracked ? 'on' : 'off'}`,
        `Phase: ${PHASE_LABELS[matched.phase] ?? matched.phase} | Progress: ${matched.progress}%`,
        matched.summary ? `Summary: ${matched.summary}` : "",
        `Milestones (${milestones.filter((m) => m.status === "done").length}/${milestones.length}):`,
        ...milestones.map((m) => `- [${m.status}] ${m.title} (${m.id})`),
        `Recent entries (${entries.length}):`,
        ...entries.map((e) => `- ${toDateKey(e.occurredAt)} [${e.kind}/${e.source}] ${e.title}`),
        ...(proposals.length > 0
          ? [`Pending proposals (${proposals.length}):`, ...proposals.map((p) => `- (${p.id}) ${p.title}`)]
          : []),
      ]
        .filter(Boolean)
        .join("\n"),
    };
  }

  return {
    ok: true,
    projects: active,
    pendingProposals: pending.filter(entry => active.some(p => p.id === entry.projectId)),
    text:
      active.length === 0
        ? "No tracked projects in Moonphase yet."
        : `Moonphase active projects (${active.length}):\n` +
          active
            .map(
              (p) =>
                `- ${p.name} (${p.id}): ${PHASE_LABELS[p.phase] ?? p.phase} ${p.progress}%`,
            )
            .join("\n"),
  };
}

export function logProgressAction(storePath, args) {
  const title = String(args.title ?? "").trim();
  if (!title) throw new Error("title is required");
  const data = loadStoreData(storePath);
  const dedupeKey = args.dedupeKey ? String(args.dedupeKey).trim() : undefined;
  if (dedupeKey) {
    const existing = data.entries.find((e) => e.dedupeKey === dedupeKey);
    if (existing) {
      const proj = data.projects.find((p) => p.id === existing.projectId);
      return {
        ok: true,
        deduplicated: true,
        entry: existing,
        project: proj,
        text: `Already recorded (${proj?.name ?? existing.projectId}): "${existing.title}" (deduplicated).`,
      };
    }
  }

  const nowIso = new Date().toISOString();
  const occurredAt =
    args.occurredAt && Number.isFinite(Date.parse(args.occurredAt))
      ? new Date(Date.parse(args.occurredAt)).toISOString()
      : nowIso;
  let project = findProject(data, args);
  if (!project) {
    const name =
      String(args.projectName ?? "").trim() ||
      (args.rootPath ? basename(String(args.rootPath).replace(/[\\/]+$/, "")) : "") ||
      "未命名项目";
    const initPct = args.progressAfter !== undefined ? clampProgress(args.progressAfter) : 0;
    const initPhase =
      args.phaseAfter && VALID_PHASES.has(args.phaseAfter)
        ? args.phaseAfter
        : suggestPhase(initPct);
    project = {
      id: `proj_${randomUUID().slice(0, 12)}`,
      name: name.slice(0, 160),
      ...(args.paseoProjectId ? { paseoProjectId: String(args.paseoProjectId) } : {}),
      ...(args.rootPath ? { rootPath: String(args.rootPath) } : {}),
      phase: initPhase,
      progress: initPct,
      progressMode: "manual",
      summary: "",
      archived: false,
      tracked: false,
      createdAt: occurredAt,
      updatedAt: nowIso,
      lastProgressAt: occurredAt,
    };
    data.projects.push(project);
  }

  const prevPct = project.progress;
  const prevPhase = project.phase;
  const nextPct = args.progressAfter !== undefined ? clampProgress(args.progressAfter) : prevPct;
  const nextPhase =
    args.phaseAfter && VALID_PHASES.has(args.phaseAfter)
      ? args.phaseAfter
      : args.progressAfter !== undefined
        ? suggestPhase(nextPct, prevPhase)
        : prevPhase;
  const kind = args.kind && VALID_KINDS.has(args.kind) ? args.kind : "checkpoint";
  const delta = args.progressAfter !== undefined ? nextPct - prevPct : undefined;

  const entry = {
    id: `ent_${randomUUID().slice(0, 12)}`,
    projectId: project.id,
    kind,
    title: title.slice(0, 240),
    ...(args.detail ? { detail: String(args.detail).trim().slice(0, 2000) } : {}),
    ...(args.progressAfter !== undefined ? { progressAfter: nextPct } : {}),
    ...(delta !== undefined && delta !== 0 ? { progressDelta: delta } : {}),
    ...(nextPhase !== prevPhase ? { phaseBefore: prevPhase, phaseAfter: nextPhase } : {}),
    source: args.source || "agent",
    ...(dedupeKey ? { dedupeKey } : {}),
    ...(args.evidence ? { evidence: String(args.evidence).trim().slice(0, 400) } : {}),
    occurredAt,
    createdAt: nowIso,
  };
  data.entries.push(entry);

  if (!project.lastProgressAt || occurredAt >= project.lastProgressAt) {
    project.progress = nextPct;
    project.phase = nextPhase;
    project.lastProgressAt = occurredAt;
  }
  project.updatedAt = nowIso;
  if (args.progressAfter !== undefined || args.phaseAfter !== undefined) {
    upsertSnapshot(data, {
      date: toDateKey(occurredAt),
      projectId: project.id,
      progress: nextPct,
      phase: nextPhase,
      note: title.slice(0, 200),
    });
  }

  saveStoreData(storePath, data);
  return {
    ok: true,
    deduplicated: false,
    entry,
    project,
    text: `Logged to Moonphase (${project.name}): "${entry.title}" — ${PHASE_LABELS[project.phase] ?? project.phase} ${project.progress}%.`,
  };
}

export function upsertMilestoneAction(storePath, args) {
  const title = String(args.title ?? "").trim();
  if (!title) throw new Error("title is required");
  const data = loadStoreData(storePath);
  const project = findProject(data, args);
  if (!project) throw new Error("Target project not found");
  const nowIso = new Date().toISOString();
  const status = args.status && VALID_MS_STATUSES.has(args.status) ? args.status : "planned";

  let idx = args.milestoneId
    ? data.milestones.findIndex((m) => m.id === args.milestoneId)
    : data.milestones.findIndex(
        (m) =>
          m.projectId === project.id &&
          ((args.externalRef && m.externalRef === args.externalRef) ||
            m.title.trim().toLowerCase() === title.toLowerCase()),
      );
  let becameDone = false;
  let milestone;
  if (idx >= 0) {
    const prev = data.milestones[idx];
    becameDone = prev.status !== "done" && status === "done";
    milestone = {
      ...prev,
      title: title.slice(0, 200),
      status,
      ...(args.targetDate ? { targetDate: args.targetDate } : {}),
      ...(args.externalRef ? { externalRef: args.externalRef } : {}),
      completedAt: status === "done" ? prev.completedAt ?? nowIso : undefined,
      updatedAt: nowIso,
    };
    data.milestones[idx] = milestone;
  } else {
    becameDone = status === "done";
    milestone = {
      id: `ms_${randomUUID().slice(0, 12)}`,
      projectId: project.id,
      title: title.slice(0, 200),
      status,
      ...(args.targetDate ? { targetDate: args.targetDate } : {}),
      ...(args.externalRef ? { externalRef: args.externalRef } : {}),
      ...(status === "done" ? { completedAt: nowIso } : {}),
      order: data.milestones.filter((m) => m.projectId === project.id).length,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    data.milestones.push(milestone);
  }

  if (project.progressMode === "milestones") {
    const pMs = data.milestones.filter((m) => m.projectId === project.id);
    const done = pMs.filter((m) => m.status === "done").length;
    project.progress = clampProgress((done / pMs.length) * 100);
    project.phase = suggestPhase(project.progress, project.phase);
  }
  if (becameDone) {
    project.lastProgressAt = nowIso;
    data.entries.push({
      id: `ent_${randomUUID().slice(0, 12)}`,
      projectId: project.id,
      kind: "milestone",
      title: `完成里程碑：${milestone.title}`.slice(0, 240),
      progressAfter: project.progress,
      milestoneId: milestone.id,
      source: args.source || "agent",
      occurredAt: nowIso,
      createdAt: nowIso,
    });
    upsertSnapshot(data, {
      date: toDateKey(nowIso),
      projectId: project.id,
      progress: project.progress,
      phase: project.phase,
      note: `完成里程碑：${milestone.title}`.slice(0, 200),
    });
  }
  project.updatedAt = nowIso;
  saveStoreData(storePath, data);
  return {
    ok: true,
    milestone,
    project,
    text: `Milestone saved (${project.name}): [${milestone.status}] ${milestone.title} (${project.progress}%).`,
  };
}

export function upsertProjectAction(storePath, args) {
  const name = String(args.name ?? "").trim();
  if (!name) throw new Error("name is required");
  const data = loadStoreData(storePath);
  const nowIso = new Date().toISOString();
  if (args.tracked !== undefined && typeof args.tracked !== "boolean") throw new Error("tracked must be boolean");
  const root = normalizePathKey(args.rootPath);
  const matches = data.projects.filter(p => args.projectId ? p.id === args.projectId
    : root ? normalizePathKey(p.rootPath) === root : p.name.trim().toLowerCase() === name.toLowerCase());
  if (matches.length > 1 || (args.projectId && !matches.length)) throw new Error("Specify a unique existing project ID from includeCandidates.");
  const existing = matches[0];
  if (args.tracked === true && (args.archived ?? existing?.archived)) throw new Error("Unarchive this project before tracking it.");
  let project;
  if (existing) {
    const nextPct = args.progress !== undefined ? clampProgress(args.progress) : existing.progress;
    const nextPhase =
      args.phase && VALID_PHASES.has(args.phase) ? args.phase : existing.phase;
    Object.assign(existing, {
      name: name.slice(0, 160),
      ...(args.summary !== undefined ? { summary: String(args.summary).trim().slice(0, 400) } : {}),
      phase: nextPhase,
      progress: nextPct,
      ...(args.progressMode ? { progressMode: args.progressMode } : {}),
      ...(args.targetDate ? { targetDate: args.targetDate } : {}),
      ...(args.rootPath ? { rootPath: args.rootPath } : {}),
      tracked: args.tracked ?? existing.tracked ?? false,
      ...(args.archived !== undefined ? { archived: Boolean(args.archived) } : {}),
      updatedAt: nowIso,
    });
    project = existing;
  } else {
    const pct = args.progress !== undefined ? clampProgress(args.progress) : 0;
    const phase = args.phase && VALID_PHASES.has(args.phase) ? args.phase : suggestPhase(pct);
    project = {
      id: `proj_${randomUUID().slice(0, 12)}`,
      name: name.slice(0, 160),
      ...(args.rootPath ? { rootPath: args.rootPath } : {}),
      phase,
      progress: pct,
      progressMode: args.progressMode === "milestones" ? "milestones" : "manual",
      summary: String(args.summary ?? "").trim().slice(0, 400),
      ...(args.targetDate ? { targetDate: args.targetDate } : {}),
      archived: Boolean(args.archived),
      tracked: args.tracked ?? false,
      createdAt: nowIso,
      updatedAt: nowIso,
      lastProgressAt: pct > 0 ? nowIso : null,
    };
    data.projects.push(project);
  }
  saveStoreData(storePath, data);
  return {
    ok: true,
    project,
    text: `Project saved: ${project.name} (${project.id}), tracking ${project.tracked && !project.archived ? 'on' : 'off'} — ${PHASE_LABELS[project.phase] ?? project.phase} ${project.progress}%.`,
  };
}

export function reviewProposalAction(storePath, args) {
  const data = loadStoreData(storePath);
  const idx = data.proposals.findIndex((p) => p.id === args.proposalId);
  if (idx < 0) throw new Error(`Proposal not found: ${args.proposalId}`);
  const prop = data.proposals[idx];
  const nowIso = new Date().toISOString();
  if (args.action === "dismiss") {
    data.proposals[idx] = { ...prop, status: "dismissed", resolvedAt: nowIso };
    if (prop.dedupeKey && !data.dismissedDedupeKeys.includes(prop.dedupeKey)) {
      data.dismissedDedupeKeys.push(prop.dedupeKey);
    }
    saveStoreData(storePath, data);
    return { ok: true, proposal: data.proposals[idx], text: `Dismissed proposal ${prop.id}.` };
  }
  const logged = logProgressAction(storePath, {
    projectId: prop.projectId,
    title: args.title ?? prop.title,
    detail: args.detail ?? prop.detail,
    kind: args.kind ?? prop.kind,
    progressAfter: args.progressAfter ?? prop.suggestedProgress,
    phaseAfter: args.phaseAfter ?? prop.suggestedPhase,
    source: prop.source,
    dedupeKey: prop.dedupeKey,
    evidence: prop.evidence,
    occurredAt: prop.occurredAt,
  });
  const latest = loadStoreData(storePath);
  const pIdx = latest.proposals.findIndex((p) => p.id === args.proposalId);
  if (pIdx >= 0) {
    latest.proposals[pIdx] = { ...latest.proposals[pIdx], status: "accepted", resolvedAt: nowIso };
    saveStoreData(storePath, latest);
  }
  return {
    ok: true,
    entry: logged.entry,
    project: logged.project,
    text: `Accepted proposal ${prop.id}: ${logged.text}`,
  };
}

function execGit(cwd, args) {
  return new Promise((res) => {
    execFile("git", args, { cwd, timeout: 5000, windowsHide: true }, (err, out) => {
      res(err ? null : String(out ?? ""));
    });
  });
}

export async function syncSignalsAction(storePath, args = {}) {
  const data = loadStoreData(storePath);
  const targets = data.projects.filter(
    (p) =>
      p.tracked === true && !p.archived &&
      p.rootPath &&
      (!args.projectId || p.id === args.projectId) &&
      (!args.projectName || p.name.toLowerCase() === String(args.projectName).toLowerCase()),
  );
  const days = Number(args.gitDays ?? 180);
  let gitCommitsIndexed = 0;
  let gitEntriesAdded = 0;
  const nowIso = new Date().toISOString();

  for (const target of targets) {
    const proj = loadStoreData(storePath).projects.find(p => p.id === target.id && p.tracked && !p.archived);
    if (!proj?.rootPath || proj.rootPath !== target.rootPath) continue;
    if (!existsSync(join(proj.rootPath, ".git"))) continue;
    const out = await execGit(proj.rootPath, [
      "log",
      "--no-merges",
      `--since=${days}.days.ago`,
      "--max-count=120",
      "--date=iso-strict",
      "--format=%H%x1f%aI%x1f%s",
    ]);
    if (!out) continue;
    const data = loadStoreData(storePath);
    const current = data.projects.find(p => p.id === proj.id && p.tracked && !p.archived && p.rootPath === proj.rootPath);
    if (!current) continue;
    const byDay = new Map();
    let latestIso = null;
    for (const line of out.split(/\r?\n/)) {
      if (!line.trim()) continue;
      const [hash, iso, ...rest] = line.split("\x1f");
      const subject = rest.join(" ").trim();
      if (!hash || !iso || !Number.isFinite(Date.parse(iso))) continue;
      const normIso = new Date(Date.parse(iso)).toISOString();
      if (!latestIso || normIso > latestIso) latestIso = normIso;
      const dk = toDateKey(normIso);
      const list = byDay.get(dk) ?? [];
      list.push({ hash, iso: normIso, subject });
      byDay.set(dk, list);
      gitCommitsIndexed += 1;
    }
    for (const [dk, commits] of byDay.entries()) {
      const pIdx = data.pulses.findIndex((x) => x.projectId === proj.id && x.date === dk);
      if (pIdx >= 0) {
        data.pulses[pIdx].commits = Math.max(data.pulses[pIdx].commits ?? 0, commits.length);
      } else {
        data.pulses.push({ projectId: proj.id, date: dk, turns: 0, workspacesCreated: 0, commits: commits.length });
      }
      const dedupeKey = `git:day:${proj.id}:${dk}`;
      if (data.dismissedDedupeKeys.includes(dedupeKey)) continue;
      if (data.entries.some((e) => e.dedupeKey === dedupeKey)) continue;
      const lead = commits[0];
      if (!lead || lead.subject.toLowerCase() === "initial commit") continue;
      data.entries.push({
        id: `ent_${randomUUID().slice(0, 12)}`,
        projectId: proj.id,
        kind: "checkpoint",
        title:
          commits.length === 1
            ? `代码提交：${lead.subject}`
            : `代码推进（${commits.length} 次提交）：${lead.subject}`,
        source: "git",
        dedupeKey,
        evidence: `${commits.length} commits (${lead.hash.slice(0, 7)})`,
        occurredAt: lead.iso,
        createdAt: nowIso,
      });
      gitEntriesAdded += 1;
    }
    if (latestIso && (!current.lastProgressAt || latestIso > current.lastProgressAt)) {
      current.lastProgressAt = latestIso;
    }
    current.lastGitSyncAt = nowIso;
    current.updatedAt = nowIso;
    data.lastSignalSyncAt = nowIso;
    saveStoreData(storePath, data);
  }
  return {
    ok: true,
    projectsScanned: targets.length,
    gitCommitsIndexed,
    gitEntriesAdded,
    text: `Synced ${targets.length} project(s): ${gitCommitsIndexed} Git commits indexed, ${gitEntriesAdded} entries added.`,
  };
}
