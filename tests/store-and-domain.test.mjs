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
      summary: "跨项目长期进度观测",
      progressMode: "milestones",
      rootPath: "C:\\_MY_WORK\\paseo-moonphase",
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

    assert.equal(store.recordActivityPulse({ rootPath: "C:\\_MY_WORK\\paseo-moonphase\\sub" }, "turn"), true);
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
    assert.equal(handlers.size, 14); // 13 RPCs + 1 subscription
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

test("client entry registers plain-function components, slash /moon command, and cleans up cleanly", async () => {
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
  assert.equal(registered.slashCommands.length, 1);
  assert.equal(registered.settingsScreens.length, 1);

  // Test /moon slash command execution
  const rpcCalls = [];
  await registered.slashCommands[0].onSubmit({
    args: "完成首版打包自检 80% #milestone",
    workspace: {
      id: "ws-1",
      projectId: "proj-1",
      projectDisplayName: "paseo-moonphase",
      projectRootPath: "C:\\_MY_WORK\\paseo-moonphase",
      directory: "C:\\_MY_WORK\\paseo-moonphase",
      name: "main",
    },
    async rpc(contract, input) {
      rpcCalls.push({ name: contract.name, input });
      return {};
    },
    openScreen() {},
  });
  assert.equal(rpcCalls.length, 1);
  assert.equal(rpcCalls[0].name, "moonphase.progress.log");
  assert.equal(rpcCalls[0].input.title, "完成首版打包自检");
  assert.equal(rpcCalls[0].input.progressAfter, 80);
  assert.equal(rpcCalls[0].input.kind, "milestone");
  assert.equal(rpcCalls[0].input.source, "slash");

  cleanup();
  assert.equal(subCleaned, true);
  assert.equal(removedCount, 8);
});
