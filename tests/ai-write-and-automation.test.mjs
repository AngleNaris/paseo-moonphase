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
const { createMoonphaseAgentTools } = await import(repoUrl("server/agent-tools.ts"));
const { workspaceProject } = await import(repoUrl("client/progress.ts"));
const bridge = await import(repoUrl("bin/store-bridge.mjs"));
const { gitCommand } = await import(repoUrl("server/git-scope.mjs"));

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

test("nested workspace beats stale parent targets but preserves unrelated coordinator writes", async () => {
  const dir = mkdtempSync(join(tmpdir(), "moonphase-routing-"));
  const file = join(dir, "ledger.json");
  const store = new MoonphaseStore(file);
  try {
    const root = "\\\\wsl.localhost\\Ubuntu-24.04\\home\\example\\Platform";
    const sub = root + "\\packages\\theme";
    const cwd = "//wsl$/Ubuntu-24.04/home/example/Platform/packages/theme/docs";
    const add = (name, rootPath) => store.upsertProject({ name, rootPath, paseoProjectId: name, tracked: true }).project;
    const parent = add("Platform", root);
    const child = add("Theme", sub);
    const other = add("Other", "D:\\Other");
    const agent = { id: "artist", workspaceId: "theme-workspace", cwd };
    const tools = createMoonphaseAgentTools(store);
    const call = (name, args, ctx = agent) => tools.find(t => t.name === "moonphase_" + name).execute(args, {agent:ctx});
    const snap = store.snapshot();
    assert.equal(workspaceProject(snap.projects, { projectId: parent.name, directory: cwd, projectRootPath: root }).id, child.id);
    assert.equal(bridge.findProject(snap, {rootPath:cwd}).id, child.id);
    assert.equal(bridge.findProject(snap, {rootPath:sub+"-old"}).id, parent.id);
    assert.equal(store.findProjectByMatch({paseoProjectId:parent.name, rootPath:cwd}).id, child.id);
    assert.match((await call("get_progress", {})).text, /Project: Theme/);
    for (const target of [{projectId:parent.id}, {projectName:parent.name}, {paseoProjectId:parent.name}, {rootPath:root}, {}]) {
      await call("log_progress", { ...target, title:"Paper" });
    }
    assert.equal(store.snapshot().entries.filter(e=>e.projectId===child.id).length, 5);
    await call("log_progress", {projectId:other.id, title:"Unrelated"});
    await call("log_progress", {title:"Platform work mentioning the theme"}, {...agent, cwd:root});
    assert.deepEqual(store.snapshot().entries.slice(-2).map(e=>e.projectId), [other.id,parent.id]);
    await call("upsert_milestone", {projectId:parent.id, title:"Paper", externalRef:"art"});
    const step = store.snapshot().milestones[0];
    assert.equal(step.projectId, child.id);
    assert.throws(()=>store.upsertMilestone({id:step.id, projectId:parent.id, title:"wrong"}), /different project/);
    assert.equal((await call("upsert_project", {projectId:parent.id, name:parent.name, summary:"Paper"})).isError, true);
    assert.equal(store.findProjectByMatch({projectId:parent.id}).summary,"");
    const bot = {id:"coordinator", cwd:"D:\\Bot"};
    const mixed = {projectId:parent.id, name:parent.name, summary:"Platform and Theme"};
    assert.equal((await call("upsert_project",mixed,bot)).isError,true);
    assert.equal((await call("upsert_milestone",{projectId:parent.id,title:"Integrate Theme"},bot)).isError,true);
    assert.equal(store.snapshot().milestones.length,1);
    assert.ok(!(await call("upsert_project",{...mixed,rootPath:root},bot)).isError);
    assert.throws(()=>bridge.upsertProjectAction(file,{...mixed,workspacePath:bot.cwd}), /nested project/);
    const args = { projectId:parent.id, workspacePath:cwd, title:"From bridge" };
    assert.equal(bridge.logProgressAction(file,args).project.id, child.id);
    assert.equal(bridge.upsertMilestoneAction(file,args).milestone.projectId, child.id);
    assert.throws(()=>bridge.upsertProjectAction(file,{...args,name:parent.name}), /parent project/);
    assert.deepEqual(gitCommand(sub, ["log"], "win32"), {
      file:"wsl.exe", args:["--distribution","Ubuntu-24.04","--cd","/home/example/Platform/packages/theme","--exec","git","--no-optional-locks","log"]
    });
  } finally {
    store.dispose();
    rmSync(dir,{recursive:true,force:true});
  }
});

test("Git digests split a shared checkout by path even for a single selected scan", async () => {
  const dir = mkdtempSync(join(tmpdir(), "moonphase-monorepo-"));
  const repo = join(dir, "repo");
  const child = join(repo, "packages", "Theme [one]");
  mkdirSync(child, {recursive:true});
  const store = new MoonphaseStore(join(dir, "store.json"));
  try {
    runGitSync(repo, ["init"]);
    for (const [folder, subject] of [[repo,"feat: platform"],[child,"feat: paper"]]) {
      writeFileSync(join(folder,"file.txt"),subject);
      runGitSync(repo,["add","."]);
      runGitSync(repo,["commit","-m",subject]);
    }
    runGitSync(repo,["tag","v1.0.0"]);
    const parent = store.upsertProject({name:"Platform", rootPath:repo,tracked:true}).project;
    const theme = store.upsertProject({name:"Theme",rootPath:child,tracked:true}).project;
    const cliPath = join(dir,"cli.json");
    writeFileSync(cliPath,store.exportBackup().json);
    for (const [p, expected] of [[parent,"feat: platform"],[theme,"feat: paper"]]) {
      const args = {projectId:p.id,includeStarcode:false};
      assert.equal((await syncProjectSignals(store,args)).gitCommitsIndexed,1);
      assert.equal((await bridge.syncSignalsAction(cliPath,args)).gitCommitsIndexed,1);
      for (const data of [store.snapshot(),bridge.loadStoreData(cliPath)]) {
        const entries = data.entries.filter(e=>e.projectId===p.id && e.kind==="checkpoint");
        assert.equal(entries.length,1);
        assert.ok(entries[0].title.endsWith(expected),entries[0].title);
        assert.equal(data.pulses.find(x=>x.projectId===p.id).commits,1);
      }
    }
    assert.deepEqual(store.snapshot().entries.filter(x=>x.kind==="milestone").map(x=>x.projectId),[parent.id]);
    assert.equal((await syncProjectSignals(store)).gitEntriesAdded,0);
  } finally {
    store.dispose();
    rmSync(dir,{recursive:true,force:true});
  }
});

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
      name: "Sample Repo", tracked: true,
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
    const { project } = store.upsertProject({ name: "MoonTest", tracked: true, rootPath: "C:\\ExampleProjects\\MoonTest" });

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
    const { project } = store.upsertProject({ name: "沉寂项目", tracked: true });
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
    assert.equal(mcpFallback.mcpServers.moonphase.env.MOONPHASE_WORKSPACE_PATH, dir);
    assert.match(mcpFallback.mcpServers.moonphase.args[0], /moonphase-mcp\.mjs$/);
    const restricted = await hooks.get("agent.open.before")({
      request: {
        ...mcpFallback,
        mcpServers: {},
        appendSystemPrompt: [],
        capabilities: { ...mcpFallback.capabilities, disabledTools: ["moonphase_log_progress"] },
      },
    });
    assert.equal(restricted, undefined, "stdio fallback must not restore a disabled tool");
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

    console.log("MCP test", child.pid, process.execPath, mcpScript, new Date().toISOString(), "stdio only");
    try {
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
      const call = async (id, name, args) => {
        send({ jsonrpc:"2.0", id, method:"tools/call", params:{ name, arguments:args } });
        return (await waitForId(id)).result.structuredContent;
      };
      const [candidate] = (await call(5, "moonphase_get_progress", {includeCandidates:true})).projects;
      assert.equal(candidate.tracked, false);
      const target = {projectId:candidate.id, name:candidate.name};
      await call(6, "moonphase_upsert_project", {...target, tracked:true});
      assert.equal((await call(7, "moonphase_get_progress", {includeAll:true})).projects.length, 1);
      await call(8, "moonphase_upsert_project", {...target, tracked:false});
      assert.equal((await call(9, "moonphase_get_progress", {includeAll:true})).projects.length, 0);
    } finally {
      child.stdin.end();
      if (child.exitCode === null && child.signalCode === null) await new Promise((resolve) => child.once("exit", resolve));
      console.log("MCP closed", child.pid, child.exitCode);
    }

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

test("Discovery, completed turns and milestone updates work without opening an editor", async () => {
  const dir = mkdtempSync(join(tmpdir(), "moonphase-automatic-"));
  const oldHome = process.env.PASEO_HOME;
  process.env.PASEO_HOME = dir;
  const hooks = new Map(), handlers = new Map();
  const settings = { ...contracts.DEFAULT_MOON_SETTINGS, turnCaptureMode: "propose",
    autoSyncGit: false, autoSyncStarcode: false };
  assert.equal(contracts.DEFAULT_MOON_SETTINGS.turnCaptureMode, "auto");
  const projects = [];
  let currentTurn;
  let message = "正在运行测试，下一步准备整理结果。";
  const paseo = {
    projects: { async list() { return { projects }; } },
    agents: { ref() { return { timeline: { async refetch() {
      return { entries: [{turnId: currentTurn, item: {type:"tool_call", name:"exec_command"}},
        {turnId: currentTurn, item: {type:"assistant_message", text: message}},
        {turnId:"unrelated", item:{type:"assistant_message", text:"已完成其他会话的无关工作。"}}] };
    } } }; } },
  };
  const cleanup = contributeServer({
    registerSettings() {
      return { read: async () => ({status: "ready", values: settings}), subscribe(fn) {
        fn({status: "ready", values: settings}); return () => {};
      } };
    },
    addHook(name, fn) { hooks.set(name, fn); return () => hooks.delete(name); },
    handle(contract, fn) { handlers.set(contract.name, fn); },
  });
  try {
    const state = () => handlers.get("moonphase.state.get")({}, {paseo});
    assert.equal((await state()).projects.length, 0);
    const cwd = join(dir, "nested");
    projects.push({ projectId: "parent", projectDisplayName: "Parent", projectRootPath: dir },
      { projectId: "child", projectDisplayName: "Child", projectRootPath: cwd });
    await hooks.get("workspace.create.after")({ workspace: { projectId: "child", cwd } }, {paseo});
    const found = await state();
    assert.equal(found.projects.length, 2);
    const projectId = found.projects.find(p => p.name === "Child").id;
    assert.equal(found.pulses.length, 0);
    assert.equal(found.projects.every(p => !p.tracked), true);
    const track = tracked => handlers.get("moonphase.projects.track")({changes:[{projectId, tracked}]});
    track(true);
    const turn = turnId => {
      currentTurn = turnId;
      return hooks.get("agent.turn.after")({
        agent: {id: "agent", cwd: join(cwd, "src")}, turnId, outcome: {kind: "completed"},
      }, {paseo});
    };
    await turn("first");
    message = "测试尚未通过，功能还没有完成。";
    await turn("second");
    message = "已完成照片预览，现在可以查看相册了。";
    await turn("third");
    await turn("third");
    const result = await state();
    assert.equal(result.proposals.length, 0);
    assert.equal(result.entries.length, 1);
    assert.equal(result.entries[0].projectId, projectId);
    assert.equal(result.entries[0].title, message);
    assert.equal(result.entries[0].progressAfter, undefined);
    const addStep = handlers.get("moonphase.milestone.upsert");
    addStep({projectId, title:"整理相册", status:"planned"});
    addStep({projectId, title:"照片预览", status:"done"});
    assert.equal((await state()).projects.find(p => p.id === projectId).progress, 50);
    track(false);
    await turn("after-removal");
    assert.equal((await state()).entries.length, result.entries.length + 1);
    assert.deepEqual((await state()).pulses, result.pulses);
  } finally {
    cleanup();
    if (oldHome === undefined) delete process.env.PASEO_HOME;
    else process.env.PASEO_HOME = oldHome;
    rmSync(dir, {recursive:true, force:true});
  }
});

test("Scheduled discovery precedes scanning and recovers after a host error", async () => {
  let attempts = 0;
  const dir = mkdtempSync(join(tmpdir(), "moonphase-auto-retry-"));
  const store = new MoonphaseStore(join(dir, "state.json"));
  const scheduler = new MoonphaseScheduler({
    store, getSettings: () => contracts.DEFAULT_MOON_SETTINGS,
    async refreshProjects() {
      if (++attempts === 1) throw new Error("offline test");
      store.syncProjects([{name:"New", rootPath:dir, paseoProjectId:"new"}]);
    },
  });
  try {
    assert.equal((await scheduler.runOnce()).syncedProjects, 0);
    assert.equal((await scheduler.runOnce()).syncedProjects, 0);
    assert.equal(store.snapshot().projects.length, 1);
    store.setTracking([{projectId:store.snapshot().projects[0].id, tracked:true}]);
    assert.equal((await scheduler.runOnce()).syncedProjects, 1);
  } finally {
    scheduler.stop();
    store.dispose();
    rmSync(dir, {recursive:true, force:true});
  }
});
