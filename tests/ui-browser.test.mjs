import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { build, stop } from "esbuild";
import { chromium } from "playwright-core";
import {
  PASEO_CLIENT_SHIM_SOURCE,
  PASEO_UI_SHIM_SOURCE,
  RN_SHIM_SOURCE,
} from "./rn-paseo-shim.mjs";
import { registerTsLoader, repoUrl } from "./ts-loader.mjs";

registerTsLoader();

const root = fileURLToPath(new URL("..", import.meta.url));
const shotsDir =
  process.env.MOONPHASE_SHOTS === "1" ? join(root, "docs/screenshots") : null;
const { MoonphaseStore } = await import(repoUrl("server/store.ts"));

const FIXED_NOW = new Date("2026-12-17T10:00:00.000Z");

const THEMES = {
  dark: {
    colors: {
      surface0: "#1c1e23",
      surface1: "#24272e",
      surface2: "#2a2e36",
      border: "#353a44",
      foreground: "#d6ccbc",
      foregroundMuted: "#9c9993",
      accent: "#916db0",
      accentForeground: "#f8f6f2",
      statusSuccess: "#5ba888",
      statusWarning: "#cfa054",
      statusDanger: "#d46a6a",
    },
    fontSize: {
      sm: 12,
      base: 14,
      lg: 16,
      xl: 20,
      "2xl": 24,
      "3xl": 28,
      "4xl": 32,
      content: 14,
      code: 13,
    },
  },
  light: {
    colors: {
      surface0: "#f7f8fa",
      surface1: "#ffffff",
      surface2: "#eef0f5",
      border: "#d8dde6",
      foreground: "#1e222a",
      foregroundMuted: "#5c6472",
      accent: "#6f4c91",
      accentForeground: "#ffffff",
      statusSuccess: "#2d7d60",
      statusWarning: "#a86b18",
      statusDanger: "#bf4343",
    },
    fontSize: {
      sm: 12,
      base: 14,
      lg: 16,
      xl: 20,
      "2xl": 24,
      "3xl": 28,
      "4xl": 32,
      content: 14,
      code: 13,
    },
  },
};

function seedSyntheticStore(filePath) {
  const store = new MoonphaseStore(filePath, () => FIXED_NOW);

  // 1. Active polishing project (5 months of progress)
  const { project: pMoon } = store.upsertProject({
    name: "月相仪 · Moonphase",
    paseoProjectId: "proj-moonphase",
    rootPath: "C:\\_MY_WORK\\paseo-moonphase",
    summary: "面向 Paseo 的跨项目长期进度观测、里程碑与趋势视图插件",
    phase: "new_moon",
    progress: 0,
    progressMode: "manual",
    targetDate: "2027-01-15",
  });
  store.logProgress({
    projectId: pMoon.id,
    kind: "phase_change",
    title: "立项并完成 Paseo 插件能力边界调研",
    progressAfter: 12,
    phaseAfter: "new_moon",
    occurredAt: "2026-08-18T10:00:00.000Z",
  });
  store.logProgress({
    projectId: pMoon.id,
    kind: "milestone",
    title: "完成原子落盘存储层与 Zod 数据模型",
    detail: "支持 Windows 重试原子替换与损坏文件自动备份恢复。",
    progressAfter: 38,
    phaseAfter: "waxing_crescent",
    occurredAt: "2026-09-26T10:00:00.000Z",
  });
  store.logProgress({
    projectId: pMoon.id,
    kind: "checkpoint",
    title: "实现跨项目推进节律热力图与进度走势图",
    progressAfter: 62,
    phaseAfter: "first_quarter",
    occurredAt: "2026-11-08T10:00:00.000Z",
  });
  store.logProgress({
    projectId: pMoon.id,
    kind: "checkpoint",
    title: "补齐工作区面板、/moon 快捷记录与全量自检",
    detail: "通过无 node_modules 编译门禁、双色主题与窄屏布局验证。",
    progressAfter: 78,
    phaseAfter: "waxing_gibbous",
    source: "agent",
    occurredAt: "2026-12-16T15:00:00.000Z",
  });
  store.proposeProgress({
    projectId: pMoon.id,
    kind: "milestone",
    title: "完成 6 项 AI 读写工具、stdio MCP 与 Git/Starcode 自动同步闭环",
    suggestedProgress: 84,
    source: "turn",
    dedupeKey: "turn:demo-agent:1",
    evidence: "来自会话「月相仪迭代」完工摘要",
    occurredAt: "2026-12-17T09:15:00.000Z",
  });
  store.upsertMilestone({ projectId: pMoon.id, title: "本地原子持久化与导入导出", status: "done", targetDate: "2026-10-01", logOnComplete: false });
  store.upsertMilestone({ projectId: pMoon.id, title: "跨项目趋势图与月度时间线", status: "done", targetDate: "2026-11-15", logOnComplete: false });
  store.upsertMilestone({ projectId: pMoon.id, title: "工作区侧栏面板与 /moon 命令", status: "done", targetDate: "2026-12-15", logOnComplete: false });
  store.upsertMilestone({ projectId: pMoon.id, title: "跨主机远端汇总与年度复盘模板", status: "in_progress", targetDate: "2027-01-15", logOnComplete: false });

  // 2. Building project with a blocker
  const { project: pStage } = store.upsertProject({
    name: "星穹分镜工作流",
    paseoProjectId: "proj-stage",
    rootPath: "C:\\_MY_WORK\\sample-stage",
    summary: "多镜头分镜节奏编排、素材批次管理与自动成片校对",
    phase: "new_moon",
    progress: 0,
    targetDate: "2027-02-20",
  });
  store.logProgress({
    projectId: pStage.id,
    kind: "checkpoint",
    title: "确立时间轴基础结构与镜头卡片模型",
    progressAfter: 25,
    phaseAfter: "waxing_crescent",
    occurredAt: "2026-10-04T10:00:00.000Z",
  });
  store.logProgress({
    projectId: pStage.id,
    kind: "blocker",
    title: "长片段音画对齐在 4K 抽帧下出现 120ms 漂移",
    detail: "已定位到可变帧率时间戳累计误差，计划下周改用定频基准。",
    progressAfter: 44,
    occurredAt: "2026-11-19T10:00:00.000Z",
  });
  store.logProgress({
    projectId: pStage.id,
    kind: "decision",
    title: "确认采用分轨时间戳索引，完成核心预览联调",
    progressAfter: 52,
    phaseAfter: "first_quarter",
    source: "starcode",
    occurredAt: "2026-12-14T10:00:00.000Z",
  });
  store.upsertMilestone({ projectId: pStage.id, title: "分镜数据结构定稿", status: "done", logOnComplete: false });
  store.upsertMilestone({ projectId: pStage.id, title: "音画定频同步器", status: "in_progress", targetDate: "2026-12-30", logOnComplete: false });
  store.upsertMilestone({ projectId: pStage.id, title: "批量导出与审片回执", status: "planned", targetDate: "2027-02-10", logOnComplete: false });
  store.proposeProgress({
    projectId: pStage.id,
    kind: "checkpoint",
    title: "完成分轨时间戳定频同步器基准验证（漂移 < 4ms）",
    suggestedProgress: 60,
    source: "turn",
    dedupeKey: "turn:demo-agent:2",
    evidence: "来自会话「分镜同步排查」完工摘要",
    occurredAt: "2026-12-17T08:40:00.000Z",
  });

  // 3. Shipped full-moon project
  const { project: pTheme } = store.upsertProject({
    name: "繁界主题与阅读分层",
    summary: "深浅双色直角视觉基线、正文亮度分层与侧栏状态分组",
    phase: "new_moon",
    progress: 0,
  });
  store.logProgress({
    projectId: pTheme.id,
    kind: "checkpoint",
    title: "完成正文三档亮度分层算法验证",
    progressAfter: 70,
    phaseAfter: "waxing_gibbous",
    occurredAt: "2026-10-22T10:00:00.000Z",
  });
  store.logProgress({
    projectId: pTheme.id,
    kind: "milestone",
    title: "v0.3 正式收口交付并完成全端回归",
    progressAfter: 100,
    phaseAfter: "full_moon",
    source: "git",
    occurredAt: "2026-11-28T10:00:00.000Z",
  });
  store.upsertMilestone({ projectId: pTheme.id, title: "深浅色双主题交付", status: "done", logOnComplete: false });
  store.upsertMilestone({ projectId: pTheme.id, title: "侧栏按状态分组视图", status: "done", logOnComplete: false });

  // 4. Stagnant active project (23 days without progress -> triggers warning)
  const { project: pAudio } = store.upsertProject({
    name: "声纹工坊实验",
    summary: "多音色采样整理、段落响度均衡与一键导出工作台",
    phase: "new_moon",
    progress: 0,
    targetDate: "2027-03-01",
  });
  store.logProgress({
    projectId: pAudio.id,
    kind: "checkpoint",
    title: "完成频谱预览组件与基础采样导入",
    progressAfter: 28,
    phaseAfter: "waxing_crescent",
    occurredAt: "2026-11-24T10:00:00.000Z",
  });
  store.upsertMilestone({ projectId: pAudio.id, title: "音频导入与波形解码", status: "done", logOnComplete: false });
  store.upsertMilestone({ projectId: pAudio.id, title: "分段响度校准管线", status: "planned", logOnComplete: false });

  // 5. Intentionally paused project (waning -> no false stagnant alarm)
  const { project: pArchive } = store.upsertProject({
    name: "离线文献索引器",
    summary: "本地 Markdown / PDF 长期知识检索工具（暂缓）",
    phase: "new_moon",
    progress: 0,
  });
  store.logProgress({
    projectId: pArchive.id,
    kind: "phase_change",
    title: "主链路完成后暂缓迭代，待下季度恢复",
    progressAfter: 35,
    phaseAfter: "waning",
    occurredAt: "2026-10-12T10:00:00.000Z",
  });

  // Seed realistic daily activity pulses across weeks
  const pulseDates = [
    "2026-09-24", "2026-09-28", "2026-10-03", "2026-10-08", "2026-10-15",
    "2026-10-21", "2026-10-27", "2026-11-02", "2026-11-06", "2026-11-09",
    "2026-11-14", "2026-11-18", "2026-11-25", "2026-12-01", "2026-12-04",
    "2026-12-08", "2026-12-10", "2026-12-12", "2026-12-15", "2026-12-16", "2026-12-17",
  ];
  for (let i = 0; i < pulseDates.length; i++) {
    const target = i % 3 === 0 ? pStage.id : pMoon.id;
    for (let t = 0; t < ((i % 4) + 1); t++) {
      store.recordActivityPulse({ projectId: target }, "turn", `${pulseDates[i]}T12:00:00.000Z`);
    }
  }

  return { store, pMoon, pStage, pAudio };
}

async function bundleHarness() {
  const result = await build({
    absWorkingDir: root,
    stdin: {
      contents: `
        import React from "react";
        import { createRoot } from "react-dom/client";
        import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
        import { MoonphaseScreen } from "./client/MoonphaseScreen";
        import { MoonphaseWorkspacePanel } from "./client/MoonphaseWorkspacePanel";
        import { MoonphaseSettingsScreen } from "./client/MoonphaseSettingsScreen";

        window.__mountMoonphase = function mountMoonphase({ mode, theme, compact, params = {}, nowMs }) {
          window.__moonphaseTheme = theme;
          window.__moonphaseToasts = [];
          const queryClient = new QueryClient({
            defaultOptions: { queries: { retry: false } },
          });
          const host = { id: "srv_local", label: "Local" };
          const layout = { compact: Boolean(compact), platform: "web" };
          const rootEl = document.getElementById("root");
          document.body.style.backgroundColor = theme.colors.surface0;
          document.body.style.color = theme.colors.foreground;

          let element;
          if (mode === "workspace-panel") {
            element = React.createElement(MoonphaseWorkspacePanel, {
              theme,
              host,
              layout,
              workspaceId: "ws-moonphase",
              params: {},
              revision: 1,
              context: "workspace",
              tab: {
                id: "tab-1",
                state: undefined,
                setModified() {},
                setTitle(t) { window.__lastTabTitle = t; },
                setState() {},
              },
              openScreen(input) { window.__lastOpenedScreen = input; },
            });
          } else if (mode === "settings") {
            element = React.createElement(MoonphaseSettingsScreen, {
              theme,
              host,
              layout,
            });
          } else {
            element = React.createElement(MoonphaseScreen, {
              theme,
              host,
              layout,
              params,
              openScreen(input) { window.__lastOpenedScreen = input; },
              navigation: {
                openAgent() {},
                openWorkspace(input) { window.__lastOpenedWorkspace = input; },
              },
              onOpenSettings() { window.__openedSettings = true; },
              nowMs,
            });
          }

          if (window.__reactRoot) window.__reactRoot.unmount();
          window.__reactRoot = createRoot(rootEl);
          window.__reactRoot.render(
            React.createElement(QueryClientProvider, { client: queryClient }, element),
          );
        };
      `,
      resolveDir: root,
      loader: "tsx",
    },
    bundle: true,
    write: false,
    format: "iife",
    platform: "browser",
    target: "es2022",
    jsx: "automatic",
    plugins: [
      {
        name: "moonphase-browser-shims",
        setup(b) {
          b.onResolve({ filter: /^react-native$/ }, () => ({ path: "rn", namespace: "shim" }));
          b.onLoad({ filter: /^rn$/, namespace: "shim" }, () => ({
            contents: RN_SHIM_SOURCE,
            loader: "js",
            resolveDir: root,
          }));
          b.onResolve({ filter: /^@getpaseo\/plugin\/client$/ }, () => ({
            path: "paseo-client",
            namespace: "shim",
          }));
          b.onLoad({ filter: /^paseo-client$/, namespace: "shim" }, () => ({
            contents: PASEO_CLIENT_SHIM_SOURCE,
            loader: "js",
            resolveDir: root,
          }));
          b.onResolve({ filter: /^@getpaseo\/plugin\/client\/ui$/ }, () => ({
            path: "paseo-ui",
            namespace: "shim",
          }));
          b.onLoad({ filter: /^paseo-ui$/, namespace: "shim" }, () => ({
            contents: PASEO_UI_SHIM_SOURCE,
            loader: "js",
            resolveDir: root,
          }));
        },
      },
    ],
  });
  return result.outputFiles[0].text;
}

const ENTRY_URL = "https://moonphase.invalid/";
let harnessCode;
let server;
let browser;
let tmpDir;

before(async () => {
  harnessCode = await bundleHarness();
  tmpDir = mkdtempSync(join(tmpdir(), "moonphase-ui-test-"));
  const chrome = join(process.env.ProgramFiles ?? "", "Google/Chrome/Application/chrome.exe");
  const executablePath =
    process.env.KFL_CHROMIUM ||
    (!existsSync(chromium.executablePath()) && existsSync(chrome) ? chrome : undefined);
  server = await chromium.launchServer({
    headless: true,
    host: "127.0.0.1",
    port: 0,
    executablePath,
  });
  browser = await chromium.connect(server.wsEndpoint());
  if (shotsDir) mkdirSync(shotsDir, { recursive: true });
});

after(async () => {
  stop();
  if (tmpDir) rmSync(tmpDir, { recursive: true, force: true });
  if (!server) return;
  const child = server.process();
  const port = Number(new URL(server.wsEndpoint()).port);
  try {
    await browser?.close();
  } finally {
    await server.close();
  }
  assert.ok(child.exitCode !== null || child.signalCode !== null);
  await new Promise((resolve, reject) => {
    const probe = createServer();
    probe.once("error", reject);
    probe.listen(port, "127.0.0.1", () => probe.close(resolve));
  });
});

async function openMountedPage(t, { store, mode = "screen", themeName = "dark", viewport = { width: 1440, height: 900 }, compact = false, params = {} }) {
  const page = await browser.newPage({
    viewport,
    deviceScaleFactor: 2,
    offline: true,
    serviceWorkers: "block",
    colorScheme: themeName,
    reducedMotion: "reduce",
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  t.after(async () => {
    await page.close();
    assert.deepEqual(errors, [], `Unexpected browser errors: ${errors.join("; ")}`);
  });

  await page.exposeFunction("__moonphaseRpc", (method, input) => {
    switch (method) {
      case "moonphase.state.get":
        return store.snapshot();
      case "moonphase.projects.sync":
        return {
          ...store.syncProjects([
            {
              paseoProjectId: "proj-new-synced",
              name: "已同步示例项目",
              rootPath: "C:\\_MY_WORK\\synced-demo",
            },
          ]),
          gitEntriesAdded: 0,
          gitCommitsIndexed: 0,
          starcodeMilestonesSynced: 0,
        };
      case "moonphase.signals.sync":
        return {
          projectsScanned: 0,
          gitCommitsIndexed: 0,
          gitEntriesAdded: 0,
          starcodeMilestonesSynced: 0,
          starcodeEntriesAdded: 0,
          state: store.snapshot(),
        };
      case "moonphase.project.upsert":
        return store.upsertProject(input);
      case "moonphase.project.delete":
        return store.deleteProject(input.projectId);
      case "moonphase.progress.log":
        return store.logProgress(input);
      case "moonphase.progress.update":
        return store.updateProgressEntry(input);
      case "moonphase.progress.delete":
        return store.deleteProgressEntry(input.entryId);
      case "moonphase.proposal.review":
        return store.reviewProposal(input);
      case "moonphase.milestone.upsert":
        return store.upsertMilestone(input);
      case "moonphase.milestone.delete":
        return store.deleteMilestone(input.milestoneId);
      case "moonphase.backup.export":
        return store.exportBackup(input.horizon ?? "90d");
      case "moonphase.backup.import":
        return store.importBackup(input.json, input.mode ?? "merge");
      default:
        throw new Error(`Unknown RPC: ${method}`);
    }
  });

  await page.route("**/*", (route) =>
    route.request().url() === ENTRY_URL
      ? route.fulfill({
          contentType: "text/html; charset=utf-8",
          body: `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><style>
            * { box-sizing: border-box; }
            html, body, #root { margin: 0; padding: 0; width: 100%; height: 100%; overflow: hidden; }
            body { font-family: "Segoe UI", "Microsoft YaHei", -apple-system, sans-serif; -webkit-font-smoothing: antialiased; }
            #root { display: flex; flex-direction: column; }
          </style></head><body><div id="root"></div></body></html>`,
        })
      : route.abort(),
  );

  await page.goto(ENTRY_URL);
  await page.evaluate(() => {
    window.__moonphaseHost = {
      locale: "zh-CN",
      settings: {
        defaultHorizon: "90d",
        stagnantDays: 14,
        autoSyncProjects: false,
        autoTrackActivity: true,
        autoSyncGit: true,
        autoSyncStarcode: true,
        turnCaptureMode: "propose",
        signalSyncIntervalMinutes: 30,
        enableStagnantReminders: false,
        showRowBadge: true,
        enableAgentTools: true,
      },
      workspaces: [
        {
          id: "ws-moonphase",
          projectId: "proj-moonphase",
          projectDisplayName: "月相仪 · Moonphase",
          projectRootPath: "C:\\_MY_WORK\\paseo-moonphase",
          directory: "C:\\_MY_WORK\\paseo-moonphase",
          name: "main",
        },
      ],
    };
  });
  await page.addScriptTag({ content: harnessCode });
  await page.evaluate(
    ({ mode, theme, compact, params, nowMs }) => {
      window.__mountMoonphase({ mode, theme, compact, params, nowMs });
    },
    { mode, theme: THEMES[themeName], compact, params, nowMs: FIXED_NOW.getTime() },
  );
  await page.waitForTimeout(120);
  return page;
}

async function assertZeroOverflowAndNoOutline(page) {
  const check = await page.evaluate(() => {
    const docOverflow = document.documentElement.scrollWidth > document.documentElement.clientWidth + 1;
    const controls = Array.from(document.querySelectorAll('[role="button"], [role="tab"], input, textarea'));
    const badFocus = [];
    for (const el of controls.slice(0, 12)) {
      el.focus();
      const cs = getComputedStyle(el);
      if (cs.outlineStyle !== "none" && cs.outlineWidth !== "0px") {
        badFocus.push({ tag: el.tagName, testid: el.getAttribute("data-testid"), outline: cs.outline });
      }
      if (cs.boxShadow && cs.boxShadow !== "none") {
        badFocus.push({ tag: el.tagName, testid: el.getAttribute("data-testid"), boxShadow: cs.boxShadow });
      }
    }
    if (document.activeElement && typeof document.activeElement.blur === "function") {
      document.activeElement.blur();
    }
    return { docOverflow, badFocus };
  });
  assert.equal(check.docOverflow, false, "Horizontal overflow detected");
  assert.deepEqual(check.badFocus, [], `Focus outline/ring violation: ${JSON.stringify(check.badFocus)}`);
}

test("Overview, Timeline, Project Detail, Modals, Workspace Panel, Settings & Empty State render and operate end-to-end", async (t) => {
  const { store, pMoon, pStage } = seedSyntheticStore(join(tmpDir, "seeded.json"));

  // 1. Wide Desktop Dark Overview + full interactive assertions
  const page = await openMountedPage(t, {
    store,
    mode: "screen",
    themeName: "dark",
    viewport: { width: 1440, height: 900 },
  });
  await page.waitForSelector('[data-testid="moonphase-overview"]');
  await assertZeroOverflowAndNoOutline(page);

  // Verify 0px shift on hover over a project row
  const rowLoc = page.locator(`[data-testid="project-row-${pMoon.id}"]`);
  const beforeBox = await rowLoc.boundingBox();
  await rowLoc.hover();
  await page.waitForTimeout(60);
  const afterBox = await rowLoc.boundingBox();
  assert.equal(Math.round(beforeBox.height), Math.round(afterBox.height), "Hover must cause 0px height shift");
  assert.equal(Math.round(beforeBox.width), Math.round(afterBox.width), "Hover must cause 0px width shift");
  await page.mouse.move(10, 10);
  await page.waitForTimeout(60);

  // Verify Pending Proposals section is visible on Overview and supports edit-accept + dismiss
  await page.waitForSelector('[data-testid="moonphase-proposals-section"]');
  assert.equal(await page.locator('[data-testid^="proposal-row-"]').count(), 2);

  if (shotsDir) {
    await page.screenshot({ path: join(shotsDir, "01-overview-dark-1440.png"), animations: "disabled" });
  }

  // Test horizon switching + trajectory project switch + filter + search
  await page.click('[data-testid="horizon-180d"]');
  await page.click(`[data-testid="trajectory-project-${pStage.id}"]`);
  await page.click('[data-testid="filter-stagnant"]');
  assert.equal(await page.locator('[data-testid^="project-row-"]').count(), 1);
  await page.click('[data-testid="filter-all"]');
  await page.fill('[data-testid="moonphase-search-input"]', "星穹");
  assert.equal(await page.locator('[data-testid^="project-row-"]').count(), 1);
  await page.fill('[data-testid="moonphase-search-input"]', "");
  assert.equal(await page.locator('[data-testid^="project-row-"]').count(), 5);
  await page.click('[data-testid="horizon-90d"]');

  // Test Tier 3 overflow menu + Esc dismissal
  await page.click('[data-testid="moonphase-overflow-btn"]');
  await page.waitForSelector('[data-testid="moonphase-overflow-menu"]');
  await page.keyboard.press("Escape");
  assert.equal(await page.locator('[data-testid="moonphase-overflow-menu"]').count(), 0);

  // 2. Wide Desktop Light Overview
  const lightPage = await openMountedPage(t, {
    store,
    mode: "screen",
    themeName: "light",
    viewport: { width: 1440, height: 900 },
  });
  await lightPage.waitForSelector('[data-testid="moonphase-overview"]');
  await assertZeroOverflowAndNoOutline(lightPage);
  if (shotsDir) {
    await lightPage.screenshot({ path: join(shotsDir, "02-overview-light-1440.png"), animations: "disabled" });
  }

  // 3. Standard Desktop 1200x800: Timeline + Project Detail + Log Progress Modal
  const stdPage = await openMountedPage(t, {
    store,
    mode: "screen",
    themeName: "dark",
    viewport: { width: 1200, height: 800 },
  });
  await stdPage.waitForSelector('[data-testid="moonphase-overview"]');
  await stdPage.click('[data-testid="moonphase-tab-timeline"]');
  await stdPage.waitForSelector('[data-testid="moonphase-timeline"]');
  await assertZeroOverflowAndNoOutline(stdPage);
  if (shotsDir) {
    await stdPage.screenshot({ path: join(shotsDir, "03-timeline-dark-1200.png"), animations: "disabled" });
  }

  // Filter timeline by milestone and back to all
  await stdPage.click('[data-testid="timeline-filter-milestone"]');
  assert.ok((await stdPage.locator('[data-testid^="timeline-entry-"]').count()) >= 1);
  await stdPage.click('[data-testid="timeline-filter-all"]');

  // Open Project Detail view
  await stdPage.click('[data-testid="moonphase-tab-overview"]');
  await stdPage.click(`[data-testid="project-row-${pMoon.id}"]`);
  await stdPage.waitForSelector('[data-testid="moonphase-project-detail"]');
  await assertZeroOverflowAndNoOutline(stdPage);
  if (shotsDir) {
    await stdPage.screenshot({ path: join(shotsDir, "04-project-detail-dark-1200.png"), animations: "disabled" });
  }

  // Add a real milestone and verify persistence in store
  await stdPage.fill('[data-testid="milestone-add-input"]', "完成首版实机安装验证");
  await stdPage.click('[data-testid="milestone-add-submit"]');
  await stdPage.waitForTimeout(80);
  assert.equal(
    store.snapshot().milestones.some((m) => m.title === "完成首版实机安装验证"),
    true,
  );

  // Open Log Progress Modal, capture modal screenshot, then submit real progress entry
  await stdPage.click('[data-testid="moonphase-primary-log"]');
  await stdPage.waitForSelector('[data-testid="moonphase-log-modal"]');
  await stdPage.fill('[data-testid="log-modal-title-input"]', "完成长期趋势视图与交互细节打磨");
  await stdPage.fill('[data-testid="log-modal-progress-input"]', "86");
  if (shotsDir) {
    await stdPage.screenshot({ path: join(shotsDir, "05-log-modal-dark-1200.png"), animations: "disabled" });
  }
  await stdPage.click('[data-testid="log-modal-submit"]');
  await stdPage.waitForTimeout(80);
  assert.equal(await stdPage.locator('[data-testid="moonphase-log-modal"]').count(), 0);
  const updatedMoon = store.snapshot().projects.find((p) => p.id === pMoon.id);
  assert.equal(updatedMoon.progress, 86);

  // 4. Workspace Panel (380x760 Explorer width)
  const panelPage = await openMountedPage(t, {
    store,
    mode: "workspace-panel",
    themeName: "dark",
    viewport: { width: 380, height: 760 },
    compact: false,
  });
  await panelPage.waitForSelector('[data-testid="moonphase-workspace-panel"]');
  await assertZeroOverflowAndNoOutline(panelPage);
  if (shotsDir) {
    await panelPage.screenshot({ path: join(shotsDir, "06-workspace-panel-dark.png"), animations: "disabled" });
  }
  await panelPage.fill('[data-testid="workspace-quick-title"]', "补充工作区快捷进展记录");
  await panelPage.fill('[data-testid="workspace-quick-progress"]', "88");
  await panelPage.click('[data-testid="workspace-quick-submit"]');
  await panelPage.waitForTimeout(80);
  assert.equal(store.snapshot().projects.find((p) => p.id === pMoon.id).progress, 88);

  // 5. Compact Narrow Layout (480x860)
  const compactPage = await openMountedPage(t, {
    store,
    mode: "screen",
    themeName: "dark",
    viewport: { width: 480, height: 860 },
    compact: true,
  });
  await compactPage.waitForSelector('[data-testid="moonphase-overview"]');
  await assertZeroOverflowAndNoOutline(compactPage);
  if (shotsDir) {
    await compactPage.screenshot({ path: join(shotsDir, "07-overview-compact-dark-480.png"), animations: "disabled" });
  }

  // 6. Empty State (1200x800)
  const emptyStore = new MoonphaseStore(join(tmpDir, "empty.json"), () => FIXED_NOW);
  const emptyPage = await openMountedPage(t, {
    store: emptyStore,
    mode: "screen",
    themeName: "dark",
    viewport: { width: 1200, height: 800 },
  });
  await emptyPage.waitForSelector('[data-testid="moonphase-empty-state"]');
  await assertZeroOverflowAndNoOutline(emptyPage);
  if (shotsDir) {
    await emptyPage.screenshot({ path: join(shotsDir, "08-empty-state-dark-1200.png"), animations: "disabled" });
  }

  // 7. Settings Screen render check + screenshot
  const settingsPage = await openMountedPage(t, {
    store,
    mode: "settings",
    themeName: "dark",
    viewport: { width: 960, height: 1120 },
  });
  await settingsPage.waitForSelector('[data-testid="moonphase-settings-screen"]');
  await assertZeroOverflowAndNoOutline(settingsPage);
  if (shotsDir) {
    await settingsPage.screenshot({ path: join(shotsDir, "09-settings-dark-960.png"), animations: "disabled" });
  }

  // 8. Exercise Proposal Edit-Accept & Entry Correction end-to-end
  const reviewPage = await openMountedPage(t, {
    store,
    mode: "screen",
    themeName: "dark",
    viewport: { width: 1200, height: 800 },
  });
  await reviewPage.waitForSelector('[data-testid="moonphase-proposals-section"]');
  const firstPropId = store.snapshot().proposals.find((p) => p.status === "pending")?.id;
  assert.ok(firstPropId);
  await reviewPage.click(`[data-testid="proposal-edit-${firstPropId}"]`);
  await reviewPage.waitForSelector('[data-testid="moonphase-edit-entry-modal"]');
  await reviewPage.fill('[data-testid="edit-entry-progress-input"]', "90");
  await reviewPage.click('[data-testid="edit-entry-submit"]');
  await reviewPage.waitForTimeout(80);
  const acceptedProp = store.snapshot().proposals.find((p) => p.id === firstPropId);
  assert.equal(acceptedProp?.status, "accepted");
  const acceptedEntry = store.snapshot().entries.find((e) => e.title === acceptedProp.title);
  assert.ok(acceptedEntry);

  // Also test correcting the newly accepted timeline entry via EditEntryModal
  await reviewPage.click('[data-testid="moonphase-tab-timeline"]');
  await reviewPage.waitForSelector('[data-testid="moonphase-timeline"]');
  await reviewPage.hover(`[data-testid="timeline-entry-${acceptedEntry.id}"]`);
  await reviewPage.click(`[data-testid="edit-entry-${acceptedEntry.id}"]`);
  await reviewPage.waitForSelector('[data-testid="moonphase-edit-entry-modal"]');
  await reviewPage.fill('[data-testid="edit-entry-title-input"]', "已通过界面修正的 AI 进展记录");
  await reviewPage.click('[data-testid="edit-entry-submit"]');
  await reviewPage.waitForTimeout(80);
  assert.equal(
    store.snapshot().entries.find((e) => e.id === acceptedEntry.id)?.title,
    "已通过界面修正的 AI 进展记录",
  );
});
