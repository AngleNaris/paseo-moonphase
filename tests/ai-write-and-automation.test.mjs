import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { registerTsLoader, repoUrl } from "./ts-loader.mjs";

registerTsLoader();

const root = fileURLToPath(new URL("..", import.meta.url));
const { MoonphaseStore } = await import(repoUrl("server/store.ts"));
const { syncProjectSignals } = await import(repoUrl("server/signal-sync.ts"));
const { extractTurnProgressSignal } = await import(repoUrl("server/turn-extractor.ts"));
const { MoonphaseScheduler } = await import(repoUrl("server/scheduler.ts"));
const { default: contributeServer } = await import(repoUrl("index.server.ts"));
const contracts = await import(repoUrl("shared/contracts.ts"));

function runGitSync(cwd, args) {
  execFileSync("git", args, {
    cwd,
    stdio: "pipe",
    windowsHide: true,
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: "Moonphase Test",
      GIT_AUTHOR_EMAIL: "test@moonphase.invalid",
      GIT_COMMITTER_NAME: "Moonphase Test",
      GIT_COMMITTER_EMAIL: "test@moonphase.invalid",
    },
  });
}

test("Git & Starcode scanners sync real commits, tags, and tasks idempotently without touching .starcode", async () => {
  const workDir = mkdtempSync(join(tmpdir(), "moonphase-signals-"));
  const repoDir = join(workDir, "sample-repo");
  const storePath = join(workDir, "moonphase-store.json");
  mkdirSync(repoDir, { recursive: true });

  try {
    runGitSync(repoDir, ["init"]);
    writeFileSync(join(repoDir, "README.md"), "# Sample\n", "utf8");
    runGitSync(repoDir, ["add", "."]);
    runGitSync(repoDir, ["commit", "-m", "feat: initialize core tracking engine"]);
    writeFileSync(join(repoDir, "index.ts"), "export const v = 2;\n", "utf8");
    runGitSync(repoDir, ["add", "."]);
    runGitSync(repoDir, ["commit", "-m", "fix: resolve atomic rename retry on windows"]);
    runGitSync(repoDir, ["tag", "-a", "v0.2.0", "-m", "Automated sync milestone"]);

    // Create a read-only Starcode v3 local progress cache fixture
    const scDir = join(repoDir, ".starcode", "local", "project-progress");
    mkdirSync(scDir, { recursive: true });
    const scCachePath = join(scDir, "cache.json");
    const scFixture = JSON.stringify({
      schemaVersion: 3,
      projectView: {
        generatedAt: "2026-12-17T08:00:00.000Z",
        totals: { registered: 2, completed: 1, accepted: 1, blocked: 0 },
        tasks: [
          { id: "local:TASK001", title: "搭建原子持久化层", state: "已完成", updatedAt: "2026-12-15T08:00:00.000Z" },
          { id: "local:TASK002", title: "接入自动信号同步", state: "进行中", updatedAt: "2026-12-17T08:00:00.000Z" },
        ],
        decisions: [
          {
            title: "默认使用提议箱模式捕获回合进展",
            statement: "避免 AI 自动猜测污染主时间线。",
            source: "dec-001",
            time: "2026-12-16T09:00:00.000Z",
          },
        ],
        timeline: [
          { title: "完成首轮边界复核", time: "2026-12-16T12:00:00.000Z", source: "tl-001" },
        ],
      },
    });
    writeFileSync(scCachePath, scFixture, "utf8");

    const store = new MoonphaseStore(storePath);
    const { project } = store.upsertProject({
      name: "Sample Repo",
      rootPath: repoDir,
      progressMode: "milestones",
    });

    const first = await syncProjectSignals(store, {
      projectId: project.id,
      includeGit: true,
      includeStarcode: true,
    });
    assert.equal(first.projectsScanned, 1);
    assert.equal(first.gitCommitsIndexed, 2);
    assert.ok(first.gitEntriesAdded >= 2); // 1 daily digest + 1 v0.2.0 tag milestone
    assert.equal(first.starcodeMilestonesSynced, 2);
    assert.equal(first.starcodeEntriesAdded, 2); // 1 decision + 1 timeline event

    const snap1 = store.snapshot();
    const updatedProj = snap1.projects.find((p) => p.id === project.id);
    assert.equal(updatedProj.progress, 50); // 1/2 Starcode milestones done!
    assert.ok(updatedProj.lastProgressAt);
    assert.equal(snap1.pulses.some((p) => p.commits >= 2), true);

    // Re-running sync must be strictly idempotent (zero duplicate entries or milestones)
    const second = await syncProjectSignals(store, {
      projectId: project.id,
      includeGit: true,
      includeStarcode: true,
    });
    assert.equal(second.gitEntriesAdded, 0);
    assert.equal(second.starcodeMilestonesSynced, 0);
    assert.equal(second.starcodeEntriesAdded, 0);
    assert.equal(store.snapshot().entries.length, snap1.entries.length);
    assert.equal(store.snapshot().milestones.length, snap1.milestones.length);
    // Starcode file must remain completely untouched
    assert.equal(readFileSync(scCachePath, "utf8"), scFixture);
  } finally {
    rmSync(workDir, { recursive: true, force: true });
  }
});

test("turn signal extractor, proposal inbox review, dismissal suppression, and entry editing work end-to-end", () => {
  // 1. Explicit [[moonphase: ...]] marker
  const explicit = extractTurnProgressSignal(
    [
      {
        turnId: "t1",
        item: {
          type: "assistant_message",
          text: "已经改好了。\n[[moonphase: 完成权限校验模块 75% #milestone]]",
        },
      },
    ],
    "t1",
    "代码代理",
  );
  assert.ok(explicit);
  assert.equal(explicit.explicitMarker, true);
  assert.equal(explicit.kind, "milestone");
  assert.equal(explicit.title, "完成权限校验模块");
  assert.equal(explicit.suggestedProgress, 75);

  // 2. Skip if turn already called moonphase_log_progress
  const skipped = extractTurnProgressSignal(
    [
      { turnId: "t2", item: { type: "tool_call", name: "moonphase_log_progress" } },
      { turnId: "t2", item: { type: "assistant_message", text: "已完成本次任务并写入月相仪。" } },
    ],
    "t2",
  );
  assert.equal(skipped.alreadyLogged, true);

  // 3. Skip pure questions without write tools
  const question = extractTurnProgressSignal(
    [{ turnId: "t3", item: { type: "assistant_message", text: "你希望默认周期选 30 天还是 90 天？" } }],
    "t3",
  );
  assert.equal(question, null);

  // 4. Natural completion summary -> proposal accept with edit -> entry correction -> dismiss suppression
  const dir = mkdtempSync(join(tmpdir(), "moonphase-prop-"));
  try {
    const store = new MoonphaseStore(join(dir, "store.json"));
    const { project } = store.upsertProject({ name: "MoonTest", rootPath: "C:\\_MY_WORK\\MoonTest" });

    const p1 = store.proposeProgress({
      projectId: project.id,
      title: "已完成自动同步管线验证",
      suggestedProgress: 68,
      dedupeKey: "turn:agent-1:t10",
      source: "turn",
    });
    assert.ok(p1.proposal);
    assert.equal(p1.deduplicated, false);

    // Duplicate proposal is ignored
    const p1Dup = store.proposeProgress({
      projectId: project.id,
      title: "已完成自动同步管线验证",
      dedupeKey: "turn:agent-1:t10",
      source: "turn",
    });
    assert.equal(p1Dup.deduplicated, true);

    // Accept with user adjustment
    const accepted = store.reviewProposal({
      proposalId: p1.proposal.id,
      action: "accept",
      title: "完成自动同步管线与测试闭环",
      progressAfter: 72,
    });
    assert.equal(accepted.entry.title, "完成自动同步管线与测试闭环");
    assert.equal(accepted.project.progress, 72);

    // User can edit/correct any logged entry afterwards
    const edited = store.updateProgressEntry({
      entryId: accepted.entry.id,
      title: "完成自动同步管线（人工校正）",
      progressAfter: 75,
    });
    assert.equal(edited.entry.title, "完成自动同步管线（人工校正）");
    assert.equal(edited.project.progress, 75);

    // Dismissed proposal permanently suppresses same dedupeKey
    const p2 = store.proposeProgress({
      projectId: project.id,
      title: "临时噪音总结",
      dedupeKey: "turn:agent-1:t11",
    });
    store.reviewProposal({ proposalId: p2.proposal.id, action: "dismiss" });
    const p2Again = store.proposeProgress({
      projectId: project.id,
      title: "临时噪音总结",
      dedupeKey: "turn:agent-1:t11",
    });
    assert.equal(p2Again.proposal, null);
    assert.equal(p2Again.deduplicated, true);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("scheduler enforces 7-day per-project reminder cooldown and respects disabledTools / MCP fallback", async () => {
  const dir = mkdtempSync(join(tmpdir(), "moonphase-sched-"));
  const prevHome = process.env.PASEO_HOME;
  const prevId = process.env.PASEO_PLUGIN_ID;
  process.env.PASEO_HOME = dir;
  process.env.PASEO_PLUGIN_ID = "moonphase-sched-test";

  try {
    const fixedNow = new Date("2026-12-17T10:00:00.000Z");
    const store = new MoonphaseStore(join(dir, "sched-store.json"), () => fixedNow);
    const { project } = store.upsertProject({ name: "沉寂项目" });
    store.logProgress({
      projectId: project.id,
      title: "旧记录",
      progressAfter: 30,
      occurredAt: "2026-11-20T10:00:00.000Z",
    });

    const sent = [];
    const scheduler = new MoonphaseScheduler({
      store,
      now: () => fixedNow,
      getSettings: () => ({
        ...contracts.DEFAULT_MOON_SETTINGS,
        autoSyncGit: false,
        autoSyncStarcode: false,
        enableStagnantReminders: true,
        stagnantDays: 14,
      }),
      notifications: {
        async send(input) {
          sent.push(input);
          return { status: "sent", notificationId: "n1" };
        },
      },
    });

    const r1 = await scheduler.runOnce();
    assert.equal(r1.remindedProjects.length, 1);
    assert.equal(sent.length, 1);

    // Second run within 7-day cooldown sends nothing
    const r2 = await scheduler.runOnce();
    assert.equal(r2.remindedProjects.length, 0);
    assert.equal(sent.length, 1);
    scheduler.stop();

    // Verify agent.open.before fallback to stdio MCP when capabilities.tools is false
    const hooks = new Map();
    const cleanup = contributeServer({
      registerSettings() {
        return {
          async read() {
            return { status: "ready", revision: "1", values: contracts.DEFAULT_MOON_SETTINGS };
          },
          subscribe(fn) {
            fn({ status: "ready", revision: "1", values: contracts.DEFAULT_MOON_SETTINGS });
            return () => {};
          },
        };
      },
      handle() {},
      addHook(name, handler) {
        hooks.set(name, handler);
        return () => hooks.delete(name);
      },
      registerProvider() {},
      registerUsageSource() {},
      registerWorktreeManager() {
        return () => {};
      },
      notifications: { async send() { return { status: "sent", notificationId: "x" }; } },
    });

    const mcpFallback = await hooks.get("agent.open.before")(
      {
        request: {
          agentId: "a1",
          workspaceId: "w1",
          provider: "external-acp",
          cwd: dir,
          reason: "create",
          purpose: "interactive",
          title: "ACP",
          background: false,
          labels: {},
          metadata: {},
          tools: [],
          env: {},
          mcpServers: {},
          capabilities: { tools: false, disabledTools: [], appendSystemPrompt: true, mcpServers: true },
        },
      },
      { paseo: {}, signal: new AbortController().signal },
    );
    assert.ok(mcpFallback?.mcpServers?.moonphase);
    assert.equal(mcpFallback.mcpServers.moonphase.type, "stdio");
    assert.match(mcpFallback.mcpServers.moonphase.args[0], /moonphase-mcp\.mjs$/);
    cleanup();
  } finally {
    if (prevHome === undefined) delete process.env.PASEO_HOME;
    else process.env.PASEO_HOME = prevHome;
    if (prevId === undefined) delete process.env.PASEO_PLUGIN_ID;
    else process.env.PASEO_PLUGIN_ID = prevId;
    rmSync(dir, { recursive: true, force: true });
  }
});

test("standalone stdio MCP server (bin/moonphase-mcp.mjs) & CLI (bin/moonphase-cli.mjs) persist atomically and sync with MoonphaseStore", async () => {
  const dir = mkdtempSync(join(tmpdir(), "moonphase-mcp-"));
  const storePath = join(dir, "moonphase-store.json");
  const mcpScript = join(root, "bin", "moonphase-mcp.mjs");
  const cliScript = join(root, "bin", "moonphase-cli.mjs");

  try {
    // 1. Test real stdio MCP server child process (NDJSON JSON-RPC 2.0)
    const child = spawn(process.execPath, [mcpScript], {
      env: { ...process.env, MOONPHASE_STORE_PATH: storePath },
      stdio: ["pipe", "pipe", "pipe"],
      windowsHide: true,
    });

    const responses = [];
    let outBuf = "";
    const waitForId = (targetId) =>
      new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error(`Timeout waiting for MCP response ${targetId}`)), 5000);
        const check = () => {
          const hit = responses.find((r) => r.id === targetId);
          if (hit) {
            clearTimeout(timer);
            resolve(hit);
          }
        };
        child.stdout.on("data", (chunk) => {
          outBuf += chunk.toString("utf8");
          let nl;
          while ((nl = outBuf.indexOf("\n")) >= 0) {
            const line = outBuf.slice(0, nl).trim();
            outBuf = outBuf.slice(nl + 1);
            if (line) {
              responses.push(JSON.parse(line));
              check();
            }
          }
        });
        check();
      });

    const send = (obj) => child.stdin.write(`${JSON.stringify(obj)}\n`);

    send({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2024-11-05" } });
    const initRes = await waitForId(1);
    assert.equal(initRes.result.serverInfo.name, "paseo-moonphase");

    send({ jsonrpc: "2.0", id: 2, method: "tools/list", params: {} });
    const listRes = await waitForId(2);
    assert.equal(listRes.result.tools.length, 6);

    send({
      jsonrpc: "2.0",
      id: 3,
      method: "tools/call",
      params: {
        name: "moonphase_log_progress",
        arguments: {
          projectName: "星海工坊",
          title: "通过外部 MCP 写入阶段里程碑",
          progressAfter: 65,
          kind: "milestone",
          dedupeKey: "mcp-test-1",
        },
      },
    });
    const callRes = await waitForId(3);
    assert.equal(callRes.result.structuredContent.ok, true);
    assert.equal(callRes.result.structuredContent.deduplicated, false);

    // Repeat with same dedupeKey -> deduplicated!
    send({
      jsonrpc: "2.0",
      id: 4,
      method: "tools/call",
      params: {
        name: "moonphase_log_progress",
        arguments: {
          projectName: "星海工坊",
          title: "通过外部 MCP 写入阶段里程碑",
          progressAfter: 65,
          dedupeKey: "mcp-test-1",
        },
      },
    });
    const dupRes = await waitForId(4);
    assert.equal(dupRes.result.structuredContent.deduplicated, true);

    child.stdin.end();
    await new Promise((resolve) => child.once("exit", resolve));

    // 2. Verify CLI reads and writes the exact same store atomically
    const cliOut = execFileSync(
      process.execPath,
      [
        cliScript,
        "milestone",
        "--store",
        storePath,
        "--project",
        "星海工坊",
        "--title",
        "接入自动化回归",
        "--status",
        "done",
        "--json",
      ],
      { encoding: "utf8", windowsHide: true },
    );
    const cliParsed = JSON.parse(cliOut);
    assert.equal(cliParsed.ok, true);
    assert.equal(cliParsed.milestone.status, "done");

    // 3. Verify MoonphaseStore absorbs external MCP + CLI writes via disk sync without clobbering
    const liveStore = new MoonphaseStore(storePath);
    const snap = liveStore.snapshot();
    assert.equal(snap.projects.length, 1);
    assert.equal(snap.projects[0].name, "星海工坊");
    assert.equal(snap.projects[0].progress, 65);
    assert.equal(snap.milestones.length, 1);
    assert.equal(snap.entries.length, 2); // 1 MCP milestone + 1 CLI milestone completion
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
