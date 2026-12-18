import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { registerTsLoader, repoUrl } from "./ts-loader.mjs";

registerTsLoader();

const root = fileURLToPath(new URL("..", import.meta.url));
const moonphase = await import(repoUrl("shared/moonphase.ts"));
const contracts = await import(repoUrl("shared/contracts.ts"));
const { MoonphaseStore } = await import(repoUrl("server/store.ts"));
const { default: contributeServer } = await import(repoUrl("index.server.ts"));

test("domain helpers parse /moon input, suggest phases, detect stagnancy, and compute heatmaps/trajectories", () => {
  assert.deepEqual(moonphase.parseSlashMoonInput("完成存储迁移 65% #milestone #上弦"), {
    title: "完成存储迁移",
    progress: 65,
    kind: "milestone",
    phase: "first_quarter",
  });
  assert.deepEqual(moonphase.parseSlashMoonInput("接口超时阻塞 #blocker"), {
    title: "接口超时阻塞",
    kind: "blocker",
  });

  assert.equal(moonphase.suggestPhaseForProgress(5), "new_moon");
  assert.equal(moonphase.suggestPhaseForProgress(30), "waxing_crescent");
  assert.equal(moonphase.suggestPhaseForProgress(55), "first_quarter");
  assert.equal(moonphase.suggestPhaseForProgress(82), "waxing_gibbous");
  assert.equal(moonphase.suggestPhaseForProgress(100), "full_moon");
  assert.equal(moonphase.suggestPhaseForProgress(60, "waning"), "waning");

  const nowMs = Date.UTC(2026, 11, 17, 12, 0, 0);
  assert.equal(
    moonphase.isProjectStagnant(
      { phase: "first_quarter", archived: false, lastProgressAt: "2026-11-25T10:00:00.000Z", createdAt: "2026-10-01T00:00:00.000Z" },
      14,
      nowMs,
    ),
    true,
  );
  assert.equal(
    moonphase.isProjectStagnant(
      { phase: "waning", archived: false, lastProgressAt: "2026-09-01T10:00:00.000Z", createdAt: "2026-08-01T00:00:00.000Z" },
      14,
      nowMs,
    ),
    false,
  );
  assert.equal(
    moonphase.isProjectStagnant(
      { phase: "full_moon", archived: false, lastProgressAt: "2026-09-01T10:00:00.000Z", createdAt: "2026-08-01T00:00:00.000Z" },
      14,
      nowMs,
    ),
    false,
  );

  const heatmap90 = moonphase.computeActivityHeatmap(
    [
      { projectId: "p1", kind: "checkpoint", occurredAt: "2026-12-16T08:00:00.000Z" },
      { projectId: "p1", kind: "milestone", occurredAt: "2026-12-15T08:00:00.000Z" },
      { projectId: "p1", kind: "checkpoint", occurredAt: "2026-10-20T08:00:00.000Z" },
    ],
    [{ projectId: "p1", date: "2026-12-16", turns: 3, workspacesCreated: 1 }],
    "90d",
    nowMs,
  );
  assert.equal(heatmap90.unit, "week");
  assert.equal(heatmap90.buckets.length, 13);
  assert.equal(heatmap90.totalEntries, 3);
  assert.equal(heatmap90.totalMilestones, 1);
  assert.equal(heatmap90.totalPulses, 4);

  const trajectory = moonphase.computeProjectTrajectory(
    { id: "p1", name: "Moonphase", progress: 75, phase: "waxing_gibbous", createdAt: "2026-10-01T00:00:00.000Z" },
    [
      { projectId: "p1", date: "2026-10-10", progress: 15, phase: "new_moon", note: "立项" },
      { projectId: "p1", date: "2026-11-12", progress: 45, phase: "first_quarter", note: "核心推进" },
      { projectId: "p1", date: "2026-12-16", progress: 75, phase: "waxing_gibbous", note: "收口验收" },
    ],
    "90d",
    nowMs,
    8,
  );
  assert.equal(trajectory.currentProgress, 75);
  assert.equal(trajectory.points.length, 8);
  assert.equal(trajectory.points[trajectory.points.length - 1].progress, 75);
});

test("MoonphaseStore persists atomically, survives cold reload, derives milestone progress, and recovers corrupt files", () => {
  const dir = mkdtempSync(join(tmpdir(), "moonphase-store-"));
  const filePath = join(dir, "moonphase-store.json");
  try {
    const fixedNow = new Date("2026-12-17T08:00:00.000Z");
    const store = new MoonphaseStore(filePath, () => fixedNow);

    const { project } = store.upsertProject({
      name: "月相仪",
      tracked: true,
      summary: "跨项目长期进度观测",
      progressMode: "milestones",
      rootPath: "C:\\ExampleProjects\\paseo-moonphase",
    });
    assert.equal(project.phase, "new_moon");
    assert.equal(project.progress, 0);

    const m1 = store.upsertMilestone({ projectId: project.id, title: "完成存储层", status: "planned" });
    const m2 = store.upsertMilestone({ projectId: project.id, title: "完成趋势图", status: "planned" });
    assert.equal(m2.project.progress, 0);

    const done1 = store.upsertMilestone({
      id: m1.milestone.id,
      projectId: project.id,
      title: "完成存储层",
      status: "done",
    });
    assert.equal(done1.project.progress, 50);
    assert.equal(done1.project.phase, "first_quarter");
    assert.equal(done1.state.entries.length, 1);
    assert.equal(done1.state.entries[0].kind, "milestone");

    const logged = store.logProgress({
      projectId: project.id,
      title: "补充斜杠命令与工作区面板",
      progressAfter: 72,
      occurredAt: "2026-12-17T09:00:00.000Z",
    });
    assert.equal(logged.project.progress, 72);
    assert.equal(logged.project.phase, "waxing_gibbous");
    assert.equal(logged.entry.progressDelta, 22);

    assert.equal(store.recordActivityPulse({ rootPath: "C:\\ExampleProjects\\paseo-moonphase\\sub" }, "turn"), true);
    assert.equal(store.snapshot().pulses.length, 1);
    assert.equal(store.snapshot().pulses[0].turns, 1);

    // Cold reload from disk into a fresh instance
    const reloaded = new MoonphaseStore(filePath, () => fixedNow);
    const snap = reloaded.snapshot();
    assert.equal(snap.projects.length, 1);
    assert.equal(snap.projects[0].progress, 72);
    assert.equal(snap.milestones.length, 2);
    assert.equal(snap.entries.length, 2);
    assert.equal(snap.snapshots.length >= 1, true);
    assert.equal(snap.pulses[0].turns, 1);

    // Export and import merge/replace
    const exported = reloaded.exportBackup("90d");
    assert.match(exported.markdown, /月相仪长期进度复盘/);
    assert.match(exported.markdown, /月相仪/);
    const otherPath = join(dir, "imported.json");
    const targetStore = new MoonphaseStore(otherPath, () => fixedNow);
    const imported = targetStore.importBackup(exported.json, "merge");
    assert.equal(imported.importedProjects, 1);
    assert.equal(imported.importedMilestones, 2);
    assert.equal(imported.importedEntries, 2);

    // Corrupt file recovery
    const corruptPath = join(dir, "corrupt.json");
    writeFileSync(corruptPath, "{ not valid json", "utf8");
    const recovered = new MoonphaseStore(corruptPath, () => fixedNow);
    assert.equal(recovered.snapshot().projects.length, 0);
    assert.ok(recovered.snapshot().storageError);
    assert.equal(
      readdirSync(dir).some((name) => name.startsWith("corrupt.json.corrupt.") && name.endsWith(".bak")),
      true,
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("server entry loads cleanly, registers all RPCs/hooks/tools, serves live stream, and tears down cleanly", async () => {
  const prevHome = process.env.PASEO_HOME;
  const prevPluginId = process.env.PASEO_PLUGIN_ID;
  const fakeHome = mkdtempSync(join(tmpdir(), "moonphase-paseo-home-"));
  const fakeProjectDir = join(fakeHome, "demo-project");
  process.env.PASEO_HOME = fakeHome;
  process.env.PASEO_PLUGIN_ID = "paseo-moonphase-test";

  let cleanup;
  try {
    const handlers = new Map();
    const hooks = new Map();
    let settingsRegistered = false;
    let settingsUnsubscribed = false;

    const mockServer = {
      registerSettings(def) {
        assert.equal(def.id, "moonphase-settings");
        settingsRegistered = true;
        return {
          async read() {
            return { status: "ready", revision: "1", values: contracts.DEFAULT_MOON_SETTINGS };
          },
          subscribe(listener) {
            listener({ status: "ready", revision: "1", values: contracts.DEFAULT_MOON_SETTINGS });
            return () => {
              settingsUnsubscribed = true;
            };
          },
        };
      },
      handle(contract, handler) {
        handlers.set(contract.name, handler);
      },
      addHook(name, handler) {
        hooks.set(name, handler);
        return () => {
          hooks.delete(name);
        };
      },
      registerProvider() {},
      registerUsageSource() {},
      registerWorktreeManager() {
        return () => {};
      },
      notifications: { async send() { return { status: "sent" }; } },
    };

    const mockPaseo = {
      projects: {
        async list() {
          return {
            projects: [
              {
                projectId: "paseo-proj-1",
                projectDisplayName: "DemoProject",
                projectRootPath: fakeProjectDir,
                projectKind: "directory",
              },
            ],
          };
        },
      },
      workspaces: {
        async list() {
          return { entries: [] };
        },
      },
      agents: {
        ref() {
          return {
            timeline: {
              async refetch() {
                return { entries: [] };
              },
            },
          };
        },
      },
    };

    cleanup = contributeServer(mockServer);
    assert.equal(settingsRegistered, true);
    assert.equal(handlers.size, 15); // 14 RPCs + 1 subscription
    assert.equal(hooks.has("agent.open.before"), true);
    assert.equal(hooks.has("workspace.create.after"), true);
    assert.equal(hooks.has("agent.turn.after"), true);

    // Trigger initial state RPC with autoSync
    const initial = await handlers.get("moonphase.state.get")({ autoSync: true }, { paseo: mockPaseo });
    assert.equal(initial.projects.length, 1);
    assert.equal(initial.projects[0].name, "DemoProject");
    assert.equal(existsSync(initial.storagePath), true);

    // Subscribe to live events stream
    const received = [];
    const abort = new AbortController();
    const subPromise = handlers.get("moonphase.events")(
      {},
      {
        paseo: mockPaseo,
        signal: abort.signal,
        async push(ev) {
          received.push(ev);
        },
      },
    );
    assert.equal(received[0]?.type, "connected");

    // Verify agent.open.before injects tools and tool execution persists progress + fires subscription
    const openRes = await hooks.get("agent.open.before")(
      {
        request: {
          agentId: "agent-1",
          workspaceId: "ws-1",
          provider: "codex",
          cwd: fakeProjectDir,
          reason: "create",
          purpose: "interactive",
          title: "Test",
          background: false,
          labels: {},
          metadata: {},
          tools: [],
          env: {},
          mcpServers: {},
          capabilities: { tools: true, disabledTools: [], appendSystemPrompt: true, mcpServers: true },
        },
      },
      { paseo: mockPaseo, signal: abort.signal },
    );
    assert.equal(openRes.tools.length, 6);
    const logTool = openRes.tools.find((t) => t.name === "moonphase_log_progress");
    const getTool = openRes.tools.find((t) => t.name === "moonphase_get_progress");
    const msTool = openRes.tools.find((t) => t.name === "moonphase_upsert_milestone");
    assert.ok(logTool && getTool && msTool);

    const logRes = await logTool.execute(
      { title: "完成渲染管线里程碑", progressAfter: 60, kind: "milestone" },
      { agent: { id: "agent-1", workspaceId: "ws-1", cwd: fakeProjectDir }, paseo: mockPaseo, signal: abort.signal },
    );
    assert.match(logRes.text, /DemoProject/);
    assert.match(logRes.text, /60%/);

    const readRes = await getTool.execute(
      {},
      { agent: { id: "agent-1", workspaceId: "ws-1", cwd: fakeProjectDir }, paseo: mockPaseo, signal: abort.signal },
    );
    assert.match(readRes.text, /60%/);
    assert.equal(received.some((e) => e.type === "updated"), true);

    const ctx = { agent: { id: "agent-1", cwd: fakeProjectDir }, paseo: mockPaseo, signal: abort.signal };
    const tracking = openRes.tools.find(t => t.name === "moonphase_upsert_project");
    assert.match((await getTool.execute({includeAll:true}, ctx)).text, /No tracked/);
    assert.match((await getTool.execute({includeCandidates:true}, ctx)).text, /untracked.*DemoProject/);
    const target = {projectId:initial.projects[0].id, name:"DemoProject"};
    assert.match((await tracking.execute({...target, tracked:true}, ctx)).text, /tracking on/);
    assert.match((await getTool.execute({includeAll:true}, ctx)).text, /DemoProject/);

    // Passive turn hook records activity pulse
    await hooks.get("agent.turn.after")(
      {
        agent: { id: "agent-1", workspaceId: "ws-1", cwd: fakeProjectDir, background: false },
        turnId: "t1",
        outcome: { kind: "completed" },
      },
      { paseo: mockPaseo, signal: abort.signal },
    );
    const afterTurn = await handlers.get("moonphase.state.get")({}, { paseo: mockPaseo });
    assert.equal(afterTurn.pulses.length, 1);
    assert.equal(afterTurn.pulses[0].turns, 1);
    assert.match((await tracking.execute({...target, tracked:false}, ctx)).text, /tracking off/);
    assert.match((await getTool.execute({includeAll:true}, ctx)).text, /No tracked/);
    assert.match((await getTool.execute({projectId:target.projectId}, ctx)).text, /60%/);
    await tracking.execute({...target, summary:"新的摘要"}, ctx);
    await tracking.execute({name:"Other"}, ctx);
    assert.match((await getTool.execute({includeAll:true}, ctx)).text, /No tracked/);

    abort.abort();
    await subPromise;
    await cleanup();
    cleanup = undefined;
    assert.equal(settingsUnsubscribed, true);
    assert.equal(hooks.size, 0);
  } finally {
    if (cleanup) await cleanup();
    if (prevHome === undefined) delete process.env.PASEO_HOME;
    else process.env.PASEO_HOME = prevHome;
    if (prevPluginId === undefined) delete process.env.PASEO_PLUGIN_ID;
    else process.env.PASEO_PLUGIN_ID = prevPluginId;
    rmSync(fakeHome, { recursive: true, force: true });
  }
});

test("client entry registers read-only components, and cleans up cleanly", async () => {
  const bundled = await build({
    absWorkingDir: root,
    entryPoints: ["index.client.tsx"],
    bundle: true,
    write: false,
    format: "cjs",
    platform: "node",
    jsx: "automatic",
    plugins: [
      {
        name: "mock-host",
        setup(b) {
          b.onResolve({ filter: /^react-native$/ }, () => ({ path: "rn", namespace: "mock" }));
          b.onLoad({ filter: /.*/, namespace: "mock" }, () => ({
            contents: `
              export const Platform = { OS: "web" };
              export const StyleSheet = { create: (x) => x };
              export const View = () => null;
              export const Text = () => null;
              export const Pressable = () => null;
              export const TextInput = () => null;
            `,
          }));
        },
      },
    ],
    external: [
      "@getpaseo/plugin",
      "@getpaseo/plugin/client",
      "@getpaseo/plugin/client/ui",
      "@tanstack/react-query",
      "react",
      "react/jsx-runtime",
      "zod",
    ],
  });

  const require = createRequire(import.meta.url);
  const cjsModule = { exports: {} };
  const fn = new Function("require", "module", "exports", bundled.outputFiles[0].text);
  fn(require, cjsModule, cjsModule.exports);
  const mod = cjsModule.exports;

  const registered = {
    screens: [],
    sidebarItems: [],
    workspacePanels: [],
    rowBadges: [],
    commands: [],
    slashCommands: [],
    settingsScreens: [],
  };
  let removedCount = 0;
  let subCleaned = false;
  const remover = () => {
    removedCount += 1;
  };

  const mockClient = {
    paseo: { hosts: { async list() { return { self: { serverId: "srv_test" } }; } } },
    subscribe() {
      return () => {
        subCleaned = true;
      };
    },
    openSettings() {},
    addScreen(c) {
      assert.equal(typeof c.Component, "function", "Screen Component must be a plain function");
      registered.screens.push(c);
      return remover;
    },
    addSidebarHeaderItem(c) {
      assert.equal(typeof c.Component, "function", "Sidebar Component must be a plain function");
      registered.sidebarItems.push(c);
      return remover;
    },
    addWorkspacePanel(c) {
      assert.equal(typeof c.Component, "function", "WorkspacePanel Component must be a plain function");
      registered.workspacePanels.push(c);
      return remover;
    },
    addWorkspaceRowBadgeItem(c) {
      assert.equal(typeof c.Component, "function", "RowBadge Component must be a plain function");
      registered.rowBadges.push(c);
      return remover;
    },
    addCommandCenterItem(c) {
      registered.commands.push(c);
      return remover;
    },
    addSlashCommand(c) {
      registered.slashCommands.push(c);
      return remover;
    },
    addSettingsScreen(c) {
      assert.equal(typeof c.Component, "function", "Settings Component must be a plain function");
      registered.settingsScreens.push(c);
      return remover;
    },
  };

  const cleanup = mod.default(mockClient);
  assert.equal(registered.screens.length, 1);
  assert.equal(registered.sidebarItems.length, 1);
  assert.equal(registered.workspacePanels.length, 1);
  assert.equal(registered.rowBadges.length, 1);
  assert.equal(registered.commands.length, 2);
  assert.equal(registered.slashCommands.length, 0);
  assert.equal(registered.settingsScreens.length, 0);

  cleanup();
  assert.equal(subCleaned, true);
  assert.equal(removedCount, 6);
});

test("Activity, missing data and proposed percentages do not invent completion", async () => {
  const {projectProgress} = await import(repoUrl("client/progress.ts"));
  const dir = mkdtempSync(join(tmpdir(), "moonphase-reader-"));
  const store = new MoonphaseStore(join(dir, "data.json"));
  try {
    const {project} = store.upsertProject({name:"Existing", tracked:true});
    const get = () => projectProgress(store.snapshot(), store.snapshot().projects[0]);
    store.proposeProgress({projectId:project.id, title:"待核实", suggestedProgress:90});
    assert.equal(get().status, "unknown");
    assert.equal(get().percent, null);
    const digest = (iso, title) => store.applyGitSyncResult(project.id, {
      dailyCommits: new Map(), latestCommitAt: iso, entries: [
        {dedupeKey:"git:day:demo", title, occurredAt:iso, kind:"checkpoint"},
      ],
    });
    digest("2026-12-17T01:00:00Z", "添加照片");
    digest("2026-12-17T02:00:00Z", "添加相册");
    assert.equal(get().status, "updated");
    assert.equal(get().percent, null);
    assert.equal(get().entries.length, 1);
    assert.equal(get().latest.title, "添加相册");
    store.upsertMilestone({projectId:project.id, title:"整理", status:"planned"});
    store.upsertMilestone({projectId:project.id, title:"预览", status:"done"});
    assert.equal(get().percent, 50);
    store.logProgress({projectId:project.id, title:"进度已重新估算", progressAfter:35, occurredAt:"2027-01-01"});
    assert.equal(get().percent, 35);
    assert.equal(get().status, "active");
    assert.equal(store.snapshot().proposals[0].status, "pending");
  } finally {
    store.dispose();
    rmSync(dir, {recursive:true, force:true});
  }
});

test("Legacy projects remain candidates until chosen, with all history retained across reload and merge", async () => {
  const {workspaceProject} = await import(repoUrl("client/progress.ts"));
  const dir = mkdtempSync(join(tmpdir(), "moonphase-tracking-"));
  const file = join(dir, "ledger.json");
  try {
    const seed = new MoonphaseStore(file);
    const parent = seed.upsertProject({name:"Same", rootPath:dir}).project;
    const child = seed.upsertProject({name:"Same", tracked:true, rootPath:join(dir,"nested")}).project;
    const id = child.id;
    seed.upsertMilestone({projectId:id,title:"计划",status:"done"});
    seed.logProgress({projectId:id,title:"进展",progressAfter:71});
    seed.proposeProgress({projectId:id,title:"建议"});
    seed.recordActivityPulse({projectId:id},"turn");
    const old = JSON.parse(seed.exportBackup().json);
    seed.dispose();
    for (const p of old.projects) delete p.tracked;
    writeFileSync(file, JSON.stringify(old));
    const store = new MoonphaseStore(file);
    assert.ok(store.snapshot().projects.every(p => !p.tracked));
    const choose = (projectId,tracked) => store.setTracking([{projectId,tracked}]);
    choose(parent.id,true);
    assert.equal(workspaceProject(store.snapshot().projects,{directory:child.rootPath}),undefined);
    assert.throws(() => store.setTracking([{projectId:id,tracked:true},{projectId:"missing",tracked:true}]));
    assert.equal(store.snapshot().projects.find(p=>p.id===id).tracked,false);
    choose(id,true);
    assert.equal(workspaceProject(store.snapshot().projects,{directory:child.rootPath}).id,id);
    choose(id,false);
    store.syncProjects([{name:child.name,paseoProjectId:"nested",rootPath:child.rootPath}]);
    assert.equal(store.recordActivityPulse({rootPath:child.rootPath},"turn"),false);
    assert.doesNotMatch(store.exportBackup().markdown,/完成里程碑：计划/);
    store.dispose();
    const restored = new MoonphaseStore(file);
    assert.equal(restored.snapshot().projects.find(p=>p.id===id).tracked,false);
    restored.setTracking([{projectId:id,tracked:true}]);
    old.projects[1].updatedAt = "2099-01-01";
    restored.importBackup(JSON.stringify(old),"merge");
    const current = restored.snapshot();
    assert.equal(current.projects.find(p=>p.id===id).tracked,true);
    assert.equal(current.projects.find(p=>p.id===id).progress,71);
    for (const key of ["entries","milestones","pulses","snapshots","proposals"]) {
      const sorted = list => [...list].sort((a,b) => (a.id ?? a.date).localeCompare(b.id ?? b.date));
      assert.deepEqual(sorted(current[key]),sorted(old[key]));
    }
    restored.dispose();
  } finally {
    rmSync(dir,{recursive:true,force:true});
  }
});

test("Client progress bucket classification and multi-key sorting behave deterministically", async () => {
  const {
    defaultSortDirection,
    isProjectCompleted,
    projectBucket,
    projectProgress,
    sortProjects,
  } = await import(repoUrl("client/progress.ts"));
  const dir = mkdtempSync(join(tmpdir(), "moonphase-sort-"));
  const file = join(dir, "ledger.json");
  try {
    let clock = "2026-12-10T10:00:00Z";
    const store = new MoonphaseStore(file, () => new Date(clock));
    const pAlpha = store.upsertProject({ name: "Alpha", tracked: true, progress: 0 }).project;
    store.logProgress({ projectId: pAlpha.id, title: "推进 A", progressAfter: 40, occurredAt: "2026-12-10T10:00:00Z" });
    clock = "2026-12-16T10:00:00Z";
    const pBeta = store.upsertProject({ name: "Beta", tracked: true, progress: 0 }).project;
    store.logProgress({ projectId: pBeta.id, title: "推进 B", progressAfter: 85, occurredAt: "2026-12-16T10:00:00Z" });
    clock = "2026-12-05T10:00:00Z";
    const pGamma = store.upsertProject({ name: "Gamma", tracked: true }).project;
    clock = "2026-12-01T10:00:00Z";
    const pDone = store.upsertProject({ name: "Delta", tracked: true, progress: 0 }).project;
    store.logProgress({ projectId: pDone.id, title: "完工 D", progressAfter: 100, phaseAfter: "full_moon", occurredAt: "2026-12-01T10:00:00Z" });
    const pFullNoPct = store.upsertProject({ name: "Epsilon", tracked: true, phase: "full_moon" }).project;
    clock = "2026-12-12T10:00:00Z";
    const pPaused = store.upsertProject({ name: "Zeta", tracked: true, progress: 0 }).project;
    store.logProgress({ projectId: pPaused.id, title: "暂缓 Z", progressAfter: 60, phaseAfter: "waning", occurredAt: "2026-12-12T10:00:00Z" });

    const snap = store.snapshot();
    const items = snap.projects.map((p) => projectProgress(snap, p));
    const byId = new Map(items.map((item) => [item.project.id, item]));

    assert.equal(isProjectCompleted(byId.get(pAlpha.id)), false);
    assert.equal(projectBucket(byId.get(pAlpha.id)), "active");
    assert.equal(isProjectCompleted(byId.get(pGamma.id)), false);
    assert.equal(isProjectCompleted(byId.get(pPaused.id)), false);
    assert.equal(isProjectCompleted(byId.get(pDone.id)), true);
    assert.equal(projectBucket(byId.get(pDone.id)), "completed");
    assert.equal(isProjectCompleted(byId.get(pFullNoPct.id)), true);

    assert.equal(defaultSortDirection("recent"), "desc");
    assert.equal(defaultSortDirection("progress"), "desc");
    assert.equal(defaultSortDirection("name"), "asc");

    const active = items.filter((item) => !isProjectCompleted(item));
    assert.deepEqual(
      sortProjects(active, "recent", "desc", false).map((i) => i.project.name),
      ["Beta", "Zeta", "Alpha", "Gamma"],
    );
    assert.deepEqual(
      sortProjects(active, "recent", "asc", false).map((i) => i.project.name),
      ["Alpha", "Zeta", "Beta", "Gamma"],
    );
    assert.deepEqual(
      sortProjects(active, "progress", "desc", false).map((i) => i.project.name),
      ["Beta", "Zeta", "Alpha", "Gamma"],
    );
    assert.deepEqual(
      sortProjects(active, "progress", "asc", false).map((i) => i.project.name),
      ["Alpha", "Zeta", "Beta", "Gamma"],
    );
    assert.deepEqual(
      sortProjects(active, "name", "asc", false).map((i) => i.project.name),
      ["Alpha", "Beta", "Gamma", "Zeta"],
    );
    assert.deepEqual(
      sortProjects(active, "name", "desc", false).map((i) => i.project.name),
      ["Zeta", "Gamma", "Beta", "Alpha"],
    );

    store.dispose();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
