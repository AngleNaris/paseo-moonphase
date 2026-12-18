import assert from "node:assert/strict";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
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
  process.env.MOONPHASE_SHOTS === "1" ? join(root, "docs/review-shots") : null;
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
  let setupTime = "2026-12-16T15:00:00Z";
  const store = new MoonphaseStore(filePath, () => setupTime ? new Date(setupTime) : FIXED_NOW);

  // 1. Active polishing project (5 months of progress)
  const { project: pMoon } = store.upsertProject({
    tracked: true,
    name: "月相仪 · Moonphase",
    paseoProjectId: "proj-moonphase",
    rootPath: "C:\\ExampleProjects\\paseo-moonphase",
    summary: "记录各项目的重要进展，方便跨月回顾。",
    phase: "new_moon",
    progress: 0,
    progressMode: "manual",
    targetDate: "2027-01-15",
  });
  store.logProgress({
    projectId: pMoon.id,
    kind: "phase_change",
    title: "确定首版范围，完成 Paseo 插件调研",
    progressAfter: 12,
    phaseAfter: "new_moon",
    occurredAt: "2026-08-18T10:00:00.000Z",
  });
  store.logProgress({
    projectId: pMoon.id,
    kind: "milestone",
    title: "项目进度已支持本地保存",
    detail: "写入失败时自动重试，遇到损坏的文件会先备份原件。",
    progressAfter: 38,
    phaseAfter: "waxing_crescent",
    occurredAt: "2026-09-26T10:00:00.000Z",
  });
  store.logProgress({
    projectId: pMoon.id,
    kind: "checkpoint",
    title: "增加按月查看项目进展的日历",
    progressAfter: 62,
    phaseAfter: "first_quarter",
    occurredAt: "2026-11-08T10:00:00.000Z",
  });
  store.logProgress({
    projectId: pMoon.id,
    kind: "checkpoint",
    title: "工作区已能查看当前项目的进度",
    detail: "在深浅两种主题和窄屏下完成了检查。",
    progressAfter: 78,
    phaseAfter: "waxing_gibbous",
    source: "agent",
    occurredAt: "2026-12-16T15:00:00.000Z",
  });
  for (const [title, kind, occurredAt] of [
    ["在侧栏显示当前项目的完成比例","checkpoint","2026-12-16T09:10:00Z"],
    ["只在有明确依据时显示百分比","decision","2026-12-09T06:20:00Z"],
    ["加入明暗两套配色","checkpoint","2026-11-21T01:30:00Z"],
    ["验证备份可以恢复项目记录","checkpoint","2026-10-04T08:00:00Z"],
  ]) store.logProgress({projectId:pMoon.id, title, kind, occurredAt, source:"turn"});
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
  store.upsertMilestone({ projectId: pMoon.id, title: "本地保存与备份", status: "done", targetDate: "2026-10-01", logOnComplete: false });
  store.upsertMilestone({ projectId: pMoon.id, title: "跨项目趋势图与月度时间线", status: "done", targetDate: "2026-11-15", logOnComplete: false });
  store.upsertMilestone({ projectId: pMoon.id, title: "工作区进度面板", status: "done", targetDate: "2026-12-15", logOnComplete: false });
  store.upsertMilestone({ projectId: pMoon.id, title: "年度回顾", status: "in_progress", targetDate: "2027-01-15", logOnComplete: false });

  setupTime = "2026-12-14T10:00:00Z";
  // 2. Building project with a blocker
  const { project: pStage } = store.upsertProject({
    tracked: true,
    name: "星穹分镜工作流",
    paseoProjectId: "proj-stage",
    rootPath: "C:\\ExampleProjects\\sample-stage",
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
    title: "采用分轨计时，预览已能同步播放画面和声音",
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

  setupTime = "2026-11-28T10:00:00Z";
  // 3. Shipped full-moon project
  const { project: pTheme } = store.upsertProject({
    tracked: true,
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
    title: "发布 0.3 版，完成各平台复测",
    progressAfter: 100,
    phaseAfter: "full_moon",
    source: "git",
    occurredAt: "2026-11-28T10:00:00.000Z",
  });
  store.upsertMilestone({ projectId: pTheme.id, title: "深浅色双主题交付", status: "done", logOnComplete: false });
  store.upsertMilestone({ projectId: pTheme.id, title: "侧栏按状态分组视图", status: "done", logOnComplete: false });

  setupTime = "2026-11-24T10:00:00Z";
  // 4. Stagnant active project (23 days without progress -> triggers warning)
  const { project: pAudio } = store.upsertProject({
    tracked: true,
    name: "声纹工坊实验",
    summary: "多音色采样整理、段落响度均衡与一键导出工作台",
    phase: "new_moon",
    progress: 0,
    targetDate: "2027-03-01",
  });
  store.logProgress({
    projectId: pAudio.id,
    kind: "checkpoint",
    title: "支持导入音频并预览频谱",
    progressAfter: 28,
    phaseAfter: "waxing_crescent",
    occurredAt: "2026-11-24T10:00:00.000Z",
  });
  store.upsertMilestone({ projectId: pAudio.id, title: "音频导入与波形解码", status: "done", logOnComplete: false });
  store.upsertMilestone({ projectId: pAudio.id, title: "分段响度校准管线", status: "planned", logOnComplete: false });

  setupTime = "2026-10-12T10:00:00Z";
  // 5. Intentionally paused project (waning -> stays in active tab, not completed)
  const { project: pArchive } = store.upsertProject({
    tracked: true,
    name: "离线文献索引器",
    summary: "本地 Markdown / PDF 长期知识检索工具（暂缓）",
    phase: "new_moon",
    progress: 0,
  });
  store.logProgress({
    projectId: pArchive.id,
    kind: "phase_change",
    title: "已支持离线检索，下季度继续更新",
    progressAfter: 35,
    phaseAfter: "waning",
    occurredAt: "2026-10-12T10:00:00.000Z",
  });

  setupTime = "2026-11-10T10:00:00Z";
  // 6. Second shipped full-moon project (for verifying Completed tab listing and sorting)
  const { project: pArchiveLog } = store.upsertProject({
    tracked: true,
    name: "夜航日志归档器",
    summary: "跨项目日志打包与按月校验工具，已完成首版交付",
    phase: "new_moon",
    progress: 0,
  });
  store.logProgress({
    projectId: pArchiveLog.id,
    kind: "milestone",
    title: "完成首版打包验收并投入日常使用",
    progressAfter: 100,
    phaseAfter: "full_moon",
    source: "agent",
    occurredAt: "2026-11-10T10:00:00.000Z",
  });
  store.upsertMilestone({ projectId: pArchiveLog.id, title: "增量归档格式定稿", status: "done", logOnComplete: false });
  store.upsertMilestone({ projectId: pArchiveLog.id, title: "首版打包验收", status: "done", logOnComplete: false });

  setupTime = "";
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

  return { store, pMoon, pStage, pAudio, pTheme, pArchive, pArchiveLog };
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
        import { publishMoonphaseEvent } from "./client/store";
        window.notifyUpdate = (ev) => publishMoonphaseEvent("srv_local", ev);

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
    args: ["--renderer-process-limit=1", "--num-raster-threads=1", "--disable-gpu", "--disable-background-networking"],
    host: "127.0.0.1",
    port: 0,
    executablePath,
  });
  const child = server.process();
  console.log("UI test", child.pid, child.spawnfile, new Date().toISOString(), new URL(server.wsEndpoint()).port, "headless Chromium");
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
  console.log("Browser closed", child.pid, "checking port", port);
  assert.ok(child.exitCode !== null || child.signalCode !== null);
  await new Promise((resolve, reject) => {
    const probe = createServer();
    probe.once("error", reject);
    probe.listen(port, "127.0.0.1", () => probe.close(resolve));
  });
});

async function openMountedPage(t, { store, locale = "zh-CN", mode = "screen", themeName = "dark", viewport = { width: 1440, height: 900 }, compact = false, workspace, params = {}, square = false, reducedMotion = "reduce" }) {
  const page = await browser.newPage({
    viewport,
    deviceScaleFactor: 2,
    offline: true,
    serviceWorkers: "block",
    colorScheme: themeName,
    reducedMotion,
  });
  page.setDefaultTimeout(6000);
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
    if (method === "moonphase.projects.track") return store.setTracking(input.changes);
    if (method === "moonphase.projects.sync") {
      assert.equal(input.includeSignals, false);
      return {state:store.snapshot()};
    }
    assert.equal(method, "moonphase.state.get");
    return store.snapshot();
  });

  await page.route("**/*", (route) =>
    route.request().url() === ENTRY_URL
      ? route.fulfill({
          contentType: "text/html; charset=utf-8",
          body: `<!doctype html><html lang="${locale}"><head><meta charset="utf-8"><style>
            * { box-sizing: border-box; }
            html, body, #root { margin: 0; padding: 0; width: 100%; height: 100%; overflow: hidden; }
            body { font-family: "Segoe UI", "Microsoft YaHei", -apple-system, sans-serif; -webkit-font-smoothing: antialiased; }
            #root { display: flex; flex-direction: column; }
            ${square ? `
              * { border-radius: 0 !important; }
              h1, [role="heading"][aria-level="1"] { border-bottom: 1px solid rgba(66, 101, 142, 0.22) !important; padding-bottom: 0.28em !important; }
              h2, [role="heading"][aria-level="2"] { border-bottom: 1px solid rgba(58, 105, 105, 0.2) !important; padding-bottom: 0.22em !important; }
            ` : ""}
          </style></head><body><div id="root"></div></body></html>`,
        })
      : route.abort(),
  );

  await page.goto(ENTRY_URL);
  await page.evaluate((locale) => {
    window.__moonphaseHost = {
      locale,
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
          projectRootPath: "C:\\ExampleProjects\\paseo-moonphase",
          directory: "C:\\ExampleProjects\\paseo-moonphase",
          name: "main",
        },
      ],
    };
  }, locale);
  if (workspace) await page.evaluate(ws => { window.__moonphaseHost.workspaces[0] = ws; }, workspace);
  await page.addScriptTag({ content: harnessCode });
  await page.evaluate(
    ({ mode, theme, compact, params, nowMs }) => {
      window.__mountMoonphase({ mode, theme, compact, params, nowMs });
    },
    { mode, theme: THEMES[themeName], compact, params, nowMs: FIXED_NOW.getTime() },
  );
  const controller = new AbortController();
  t.after(() => controller.abort());
  store.subscribe(ev => ev.type === "updated" ? page.evaluate(e => window.notifyUpdate(e), ev) : undefined, controller.signal);
  await page.waitForTimeout(120);
  return page;
}

async function assertZeroOverflowAndNoOutline(page) {
  const check = await page.evaluate(() => {
    const docOverflow = document.documentElement.scrollWidth > document.documentElement.clientWidth + 1;
    const controls = Array.from(document.querySelectorAll('[role="button"], [role="tab"], input, textarea'));
    const badFocus = [];
    const badLeftStripes = [];
    for (const el of Array.from(document.querySelectorAll("div"))) {
      const cs = getComputedStyle(el);
      const bl = parseFloat(cs.borderLeftWidth) || 0;
      const bt = parseFloat(cs.borderTopWidth) || 0;
      const br = parseFloat(cs.borderRightWidth) || 0;
      const bb = parseFloat(cs.borderBottomWidth) || 0;
      if (bl > 1.5 && (bl > bt + 0.5 || bl > br + 0.5 || bl > bb + 0.5)) {
        badLeftStripes.push({ kind: "borderLeft", testid: el.getAttribute("data-testid"), bl, bt, br, bb });
      }
      if (cs.position === "absolute" && (parseFloat(cs.left) || 0) <= 2) {
        const rect = el.getBoundingClientRect();
        if (rect.width >= 2 && rect.width <= 6 && rect.height >= 16 && cs.backgroundColor !== "rgba(0, 0, 0, 0)") {
          badLeftStripes.push({ kind: "leftBar", testid: el.parentElement?.getAttribute("data-testid"), width: rect.width, height: rect.height });
        }
      }
    }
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
    return { docOverflow, badFocus, badLeftStripes };
  });
  assert.equal(check.docOverflow, false, "Horizontal overflow detected");
  assert.deepEqual(check.badFocus, [], `Focus outline/ring violation: ${JSON.stringify(check.badFocus)}`);
  assert.deepEqual(check.badLeftStripes, [], `Left accent stripe violation: ${JSON.stringify(check.badLeftStripes)}`);
}

async function assertStaticAlignment(page) {
  await page.mouse.move(0, 0);
  await page.waitForTimeout(30);
  const report = await page.evaluate(() => {
    const issues = [];
    const rectOf = (sel) => document.querySelector(sel)?.getBoundingClientRect() ?? null;
    const close = (a, b, tol, label) => {
      if (Math.abs(a - b) > tol) issues.push(`${label}: ${a.toFixed(1)} vs ${b.toFixed(1)} (diff ${(a - b).toFixed(1)}px)`);
    };

    const tabBar = rectOf('[data-testid="moonphase-tab-bar"]');
    const tabs = rectOf('[data-testid="moonphase-status-tabs"]');
    const manageBtn = rectOf('[data-testid="manage-projects-button"]');
    const sortBar = rectOf('[data-testid="moonphase-sort-bar"]');
    if (document.querySelector('[data-testid="moonphase-topbar"]')) {
      issues.push("deprecated moonphase-topbar should not render");
    }
    if (tabBar && tabs && manageBtn) {
      close(tabs.top, manageBtn.top, 0.5, "tabs.top vs manageBtn.top");
      close(tabs.height, manageBtn.height, 0.5, "tabs.height vs manageBtn.height");
      close(manageBtn.right, tabBar.right, 0.5, "manageBtn.right vs tabBar.right");
      if (manageBtn.left < tabs.right) {
        issues.push(`manageBtn overlaps tabs (${manageBtn.left.toFixed(1)} < ${tabs.right.toFixed(1)})`);
      }
    }
    if (tabBar && sortBar) {
      close(tabBar.left, sortBar.left, 1.5, "tabBar.left vs sortBar.left");
      close(tabBar.right, sortBar.right, 1.5, "tabBar.right vs sortBar.right");
      const tabActive = rectOf('[data-testid="tab-active"]');
      const tabCompleted = rectOf('[data-testid="tab-completed"]');
      if (tabActive && tabCompleted) {
        close(tabActive.width, tabCompleted.width, 1.5, "tab widths equal");
      }
      const sortOpts = ["sort-recent", "sort-progress", "sort-name"].map((id) => rectOf(`[data-testid="${id}"]`)).filter(Boolean);
      if (sortOpts.length === 3) {
        close(sortOpts[0].width, sortOpts[1].width, 1.5, "sort option widths 0 vs 1");
        close(sortOpts[1].width, sortOpts[2].width, 1.5, "sort option widths 1 vs 2");
      }
      const sortDir = rectOf('[data-testid="sort-direction"]');
      const radioGroup = document.querySelector('[role="radiogroup"]')?.getBoundingClientRect();
      if (sortDir && radioGroup) {
        close(sortDir.height, radioGroup.height, 1.5, "sortDir height vs radioGroup height");
        if (manageBtn && tabs) {
          close(manageBtn.width, sortDir.width, 0.5, "manageBtn width vs sortDir width");
          close(manageBtn.height, sortDir.height, 0.5, "manageBtn height vs sortDir height");
          close(manageBtn.left, sortDir.left, 0.5, "manageBtn.left vs sortDir.left");
          close(manageBtn.right, sortDir.right, 0.5, "manageBtn.right vs sortDir.right");
          close(tabs.left, radioGroup.left, 0.5, "tabs.left vs radioGroup.left");
          close(tabs.right, radioGroup.right, 0.5, "tabs.right vs radioGroup.right");
          const manageEl = document.querySelector('[data-testid="manage-projects-button"]');
          if ((manageEl?.innerText?.trim() ?? "") !== "") {
            issues.push(`manage-projects-button should be icon-only, found text: ${manageEl?.innerText?.trim()}`);
          }
        }
      }
      const rowHeads = Array.from(document.querySelectorAll('[data-testid^="row-head-"]'));
      const rowMetas = Array.from(document.querySelectorAll('[data-testid^="row-meta-"]'));
      for (const el of rowHeads.slice(0, 6)) {
        const r = el.getBoundingClientRect();
        const title = el.querySelector(":scope > span").getBoundingClientRect();
        close(title.right, r.right, 0.5, "project title fills row");
        close(r.left, tabBar.left, 1.5, `${el.getAttribute("data-testid")}.left vs tabBar.left`);
        close(r.right, tabBar.right, 1.5, `${el.getAttribute("data-testid")}.right vs tabBar.right`);
      }
      for (const date of document.querySelectorAll('[data-testid^="row-date-"]')) {
        close(date.getBoundingClientRect().right, tabBar.right, 1.5, "project date vs tabBar.right");
      }
      for (const el of rowMetas.slice(0, 6)) {
        const r = el.getBoundingClientRect();
        close(r.left, tabBar.left, 1.5, `${el.getAttribute("data-testid")}.left vs tabBar.left`);
        close(r.right, tabBar.right, 1.5, `${el.getAttribute("data-testid")}.right vs tabBar.right`);
      }
    }

    const tlHeader = rectOf('[data-testid="timeline-header"]');
    const stepsHeader = rectOf('[data-testid="steps-header"]');
    if (tlHeader && stepsHeader) {
      close(tlHeader.top, stepsHeader.top, 0.5, "timelineHeader.top vs stepsHeader.top");
      close(tlHeader.bottom, stepsHeader.bottom, 0.5, "timelineHeader.bottom vs stepsHeader.bottom");
      close(tlHeader.height, stepsHeader.height, 0.5, "timelineHeader.height vs stepsHeader.height");
    }

    const tlHeading = rectOf('[data-testid="timeline-heading"]');
    const stepsHeading = rectOf('[data-testid="steps-heading"]');
    if (tlHeading && stepsHeading && stepsHeader) {
      const tlCenter = tlHeading.top + tlHeading.height / 2;
      const stCenter = stepsHeading.top + stepsHeading.height / 2;
      close(tlCenter, stCenter, 1.0, "timelineHeading.centerY vs stepsHeading.centerY");
    }

    const tlFirstDate = rectOf('[data-testid="timeline-first-date"]');
    if (tlHeading && tlFirstDate) {
      close(tlHeading.left, tlFirstDate.left, 1.5, "timelineHeading.left vs firstDate.left");
    }

    const tlSearch = rectOf('[data-testid="timeline-search-wrap"]');
    const tlSearchBox = rectOf('[data-testid="timeline-search-box"]');
    if (tlHeader && tlSearchBox) {
      const headerInnerCenter = tlHeader.top + (tlHeader.height - 1) / 2;
      const searchCenter = tlSearchBox.top + tlSearchBox.height / 2;
      close(searchCenter, headerInnerCenter, 1.0, "searchBox.centerY vs timelineHeaderInner.centerY");
      // Symmetric top / bottom / right margins around search box inside timeline-header
      const topGap = tlSearchBox.top - tlHeader.top;
      const bottomGap = (tlHeader.bottom - 1) - tlSearchBox.bottom;
      const rightGap = tlHeader.right - tlSearchBox.right;
      close(rightGap, topGap, 1.0, "searchBox rightGap vs topGap");
      close(rightGap, bottomGap, 1.0, "searchBox rightGap vs bottomGap");
      if (stepsHeader) {
        const stepsInnerCenter = stepsHeader.top + (stepsHeader.height - 1) / 2;
        close(searchCenter, stepsInnerCenter, 1.0, "searchBox.centerY vs stepsHeaderInner.centerY");
      }
    }
    const eventRights = Array.from(document.querySelectorAll('[data-testid^="tl-right-"]'));
    const hasChevrons = document.querySelectorAll('[data-testid^="tl-chevron-"]').length > 0;
    if (tlSearch && hasChevrons && eventRights.length) {
      for (const el of eventRights.slice(0, 8)) {
        const r = el.getBoundingClientRect();
        close(r.right, tlSearch.right, 1.5, `${el.getAttribute("data-testid")}.right vs search.right`);
      }
    }

    // Verify timeline row chevrons are vertically centered on their summary block (and whole row when collapsed)
    const chevrons = Array.from(document.querySelectorAll('[data-testid^="tl-chevron-"]'));
    for (const ch of chevrons.slice(0, 8)) {
      const id = ch.getAttribute("data-testid").replace(/^tl-chevron-/, "");
      const summary = document.querySelector(`[data-testid="tl-summary-${id}"]`);
      const row = document.querySelector(`[data-testid="event-${id}"]`);
      const chRect = ch.getBoundingClientRect();
      const chCenter = chRect.top + chRect.height / 2;
      if (summary) {
        const sRect = summary.getBoundingClientRect();
        const sCenter = sRect.top + sRect.height / 2;
        close(chCenter, sCenter, 1.0, `tl-chevron-${id}.centerY vs tl-summary.centerY`);
      }
      if (row && row.getAttribute("aria-expanded") === "false") {
        const rRect = row.getBoundingClientRect();
        const rCenter = rRect.top + rRect.height / 2;
        close(chCenter, rCenter, 1.0, `tl-chevron-${id}.centerY vs collapsed event row.centerY`);
      }
    }
    return issues;
  });
  assert.deepEqual(report, [], `Static non-hover alignment violation: ${report.join("; ")}`);
}

async function verifyReader(page, name) {
  assert.equal(await page.locator('input:not([placeholder="查找记录"]),textarea,select,[role="checkbox"],[role="switch"],[role="dialog"]').count(), 0);
  assert.equal(await page.getByRole("button", {name: /^(采纳|忽略|同步信号|记录进展|导入备份|编辑|删除)$/}).count(), 0);
  assert.equal(await page.getByText("待确认进展", {exact: true}).count(), 0);
  await page.mouse.move(0, 0);
  // Ensure no visible moon-phase names in sidebar rows or hero header, and no redundant "进行中" under active tab/hero
  const copyViolations = await page.evaluate(() => {
    const issues = [];
    const phaseRe = /(?:新月|娥眉|上弦|盈凸|满月|休眠)/;
    const hero = document.querySelector('[data-testid="hero-header"]');
    if (hero) {
      const heroMeta = hero.querySelector('[data-testid="hero-meta"]');
      const heroMetaText = heroMeta?.innerText?.trim() ?? "";
      if (phaseRe.test(heroMetaText)) issues.push(`hero-meta contains phase name: ${heroMetaText}`);
      if (/进行中/.test(heroMetaText)) issues.push(`hero-meta contains redundant 进行中: ${heroMetaText}`);
    }
    const activeTabSelected = document.querySelector('[data-testid="tab-active"]')?.getAttribute("aria-selected") === "true";
    for (const meta of Array.from(document.querySelectorAll('[data-testid^="row-meta-"]'))) {
      const text = meta.innerText?.trim() ?? "";
      if (phaseRe.test(text)) issues.push(`${meta.getAttribute("data-testid")} contains phase name: ${text}`);
      if (activeTabSelected && /(?:^|\s)进行中(?:\s|$)/.test(text)) {
        issues.push(`${meta.getAttribute("data-testid")} contains redundant 进行中 in active tab: ${text}`);
      }
    }
    return issues;
  });
  assert.deepEqual(copyViolations, [], `Redundant phase/status text violation: ${copyViolations.join("; ")}`);
  // Ensure UI titles never emit h1 / [role="heading"][aria-level="1"] or acquire FanFrame heading underlines
  const titleUnderlineIssues = await page.evaluate(() => {
    const issues = [];
    for (const id of ["hero-title", "timeline-title", "topbar-title", "manage-title"]) {
      const el = document.querySelector(`[data-testid="${id}"]`);
      if (!el) continue;
      const cs = getComputedStyle(el);
      if (el.getAttribute("role") === "heading" || /^H[1-6]$/.test(el.tagName)) {
        issues.push(`${id} uses heading role/tag (${el.tagName} role=${el.getAttribute("role")})`);
      }
      if ((parseFloat(cs.borderBottomWidth) || 0) > 0) {
        issues.push(`${id} has unexpected borderBottomWidth: ${cs.borderBottomWidth}`);
      }
      if ((parseFloat(cs.paddingBottom) || 0) > 0) {
        issues.push(`${id} has unexpected paddingBottom: ${cs.paddingBottom}`);
      }
    }
    return issues;
  });
  assert.deepEqual(titleUnderlineIssues, [], `Unexpected title underline/hairline: ${titleUnderlineIssues.join("; ")}`);
  if (shotsDir && name) await page.screenshot({ path: join(shotsDir, name + ".png"), animations: "disabled" });
  await assertStaticAlignment(page);
  await assertZeroOverflowAndNoOutline(page);
}

test("Store previews use synthetic projects and the selected host language", async t => {
  const store = new MoonphaseStore(join(tmpDir, "english.json"), () => FIXED_NOW);
  const zh = seedSyntheticStore(join(tmpDir, "chinese.json"));
  t.after(() => { store.dispose(); zh.store.dispose(); });
  const { project } = store.upsertProject({
    name: "Night sky atlas", tracked: true, targetDate: "2027-01-15",
    summary: "An offline field guide for finding constellations from a campsite.",
  });
  for (const [date, title, progressAfter] of [
    ["08-18", "Mapped the first 12 constellations", 12],
    ["09-26", "Saved star charts for offline use", 38],
    ["10-04", "Verified downloads on slow connections", 44],
    ["11-08", "Added a calendar for meteor showers", 56],
    ["11-21", "Added a red night mode for field use", 62],
    ["12-09", "Checked labels against the winter sky", 70],
    ["12-16", "Tested the field guide on a phone", 78],
  ]) store.logProgress({
    projectId: project.id, title, kind: "checkpoint", progressAfter,
    occurredAt: "2026-" + date + "T15:00:00Z",
    detail: progressAfter === 78 ? "The guide now fits on a narrow screen without horizontal scrolling." : undefined,
  });
  for (const title of ["Star charts", "Offline access", "Night mode", "Winter field test"]) {
    store.upsertMilestone({ projectId: project.id, title, logOnComplete: false,
      status: title === "Winter field test" ? "in_progress" : "done" });
  }
  for (const [name, title, progressAfter] of [
    ["Storyboard editor", "Synced audio with the preview", 52],
    ["Sound library", "Imported the first recordings", 28],
    ["Research archive", "Indexed field notes", 35],
    ["Reading theme", "Released the first version", 100],
  ]) {
    const item = store.upsertProject({ name, tracked: true });
    store.logProgress({ projectId: item.project.id, title, kind: "checkpoint", progressAfter,
      occurredAt: "2026-12-10T10:00:00Z" });
  }
  const viewport = { width: 1220, height: 700 };
  const page = await openMountedPage(t, { store, locale: "en", viewport, params: { projectId: project.id } });
  await page.getByText("Timeline", { exact: true }).waitFor();
  await page.getByText("Tested the field guide on a phone", { exact: true }).first().waitFor();
  assert.doesNotMatch(await page.locator("body").innerText(), /\p{Script=Han}/u);
  if (process.env.MOONPHASE_STORE_MEDIA !== "1") return;
  const capture = async (target, file) => {
    await target.mouse.move(0, 0);
    await target.screenshot({ path: join(root, "docs/preview", file), animations: "disabled" });
  };
  await capture(page, "overview-en.png");
  const dark = await openMountedPage(t, { store: zh.store, viewport, params: { projectId: zh.pMoon.id } });
  await dark.getByTestId("history-" + zh.pMoon.id).waitFor();
  await capture(dark, "overview.png");
  const light = await openMountedPage(t, { store: zh.store, themeName: "light", viewport, params: { projectId: zh.pTheme.id } });
  await light.getByTestId("history-" + zh.pTheme.id).waitFor();
  await capture(light, "completed.png");
  const { MOONPHASE_SVG_ICON } = await import(repoUrl("client/icons.ts"));
  const icon = await browser.newPage({ viewport: { width: 256, height: 256 }, offline: true });
  try {
    await icon.setContent(`<body style="margin:0;background:#1c1e23;color:#d4b5f5">${MOONPHASE_SVG_ICON.svg}</body>`);
    await capture(icon, "icon.png");
  } finally {
    await icon.close();
  }
});

test("Read-only overview and workspace follow store events without user input", async t => {
  const { store, pMoon, pTheme } = seedSyntheticStore(join(tmpDir, "seeded.json"));
  const initial = store.snapshot();
  const page = await openMountedPage(t, { store });
  const row = page.getByTestId("project-row-" + pMoon.id);
  await row.waitFor();
  assert.doesNotMatch(await row.innerText(), /\d+%/);
  assert.match(await page.getByTestId("hero-header").innerText(), /78%/);
  // Default tab shows only in-progress projects (4); completed projects (2) are in the Completed tab.
  assert.equal(await page.getByTestId("tab-active").getAttribute("aria-selected"), "true");
  assert.equal(await page.getByTestId("tab-completed").getAttribute("aria-selected"), "false");
  assert.equal(await page.locator('[data-testid^="project-row-"]').count(), 4);
  assert.equal(await page.getByTestId("project-row-" + pTheme.id).count(), 0);
  await page.getByTestId("tab-completed").click();
  assert.equal(await page.getByTestId("tab-completed").getAttribute("aria-selected"), "true");
  assert.equal(await page.locator('[data-testid^="project-row-"]').count(), 2);
  await page.getByTestId("project-row-" + pTheme.id).waitFor();
  assert.doesNotMatch(await page.getByTestId("project-row-" + pTheme.id).innerText(), /100%/);
  await page.getByTestId("tab-active").click();
  await row.waitFor();

  const panel = await openMountedPage(t, { store, mode: "workspace-panel", viewport: { width: 380, height: 820 } });
  await panel.getByText("78%").first().waitFor();
  await verifyReader(panel);
  assert.deepEqual(store.snapshot(), initial);

  store.logProgress({ projectId: pMoon.id, title: "项目进度现在会自动更新", progressAfter: 85, source: "agent" });
  for (const surface of [page, panel]) {
    await surface.getByTestId("hero-header").getByText("85%").waitFor({timeout: 4000});
    await surface.locator('[data-testid^="tl-summary-"]').filter({ hasText: "项目进度现在会自动更新" })
      .getByText("85%").waitFor({timeout: 4000});
  }
  const updated = store.snapshot();
  await row.press("Enter");
  await page.getByTestId("history-" + pMoon.id).waitFor();
  await page.getByRole("button",{name:/声纹工坊实验/}).press("Space");
  await page.getByTestId("history-" + pMoon.id).waitFor({state:"detached"});
  assert.equal(await page.getByTestId("history-" + pMoon.id).count(), 0);
  assert.deepEqual(store.snapshot(), updated);
  await page.evaluate(() => {
    const rpc = window.__moonphaseRpc;
    window.__moonphaseRpc = async () => { throw new Error("test interruption"); };
    window.reconnect = () => { window.__moonphaseRpc = rpc; };
    window.notifyUpdate({type:"updated", seq:900});
  });
  await page.getByText(/暂时无法更新/).waitFor({timeout: 4000});
  assert.match(await row.innerText(), /项目进度现在会自动更新/);
  assert.doesNotMatch(await row.innerText(), /\d+%/);
  await page.evaluate(() => {
    window.reconnect();
    window.notifyUpdate({type:"connected", seq:901});
  });
  await page.getByText(/暂时无法更新/).waitFor({state:"hidden", timeout: 4000});
  assert.match(await row.innerText(), /项目进度现在会自动更新/);
  assert.doesNotMatch(await row.innerText(), /\d+%/);
  const empty = new MoonphaseStore(join(tmpDir, "empty.json"));
  const blank = await openMountedPage(t, { store: empty, viewport: {width: 900, height: 540} });
  await blank.getByTestId("moonphase-empty-state").waitFor();
  await verifyReader(blank, "06-empty");
  const [candidate] = empty.syncProjects([{paseoProjectId: "auto", name: "新项目"}]).state.projects;
  await blank.waitForTimeout(300);
  assert.equal(await blank.getByText("新项目").count(), 0);
  await blank.getByText("管理项目").click();
  await blank.getByRole("checkbox").click();
  await blank.getByText("保存选择").click();
  await blank.getByTestId("project-row-" + candidate.id).waitFor();
  assert.doesNotMatch(await blank.locator("body").innerText(), /0%/);
});

test("Desktop, compact, tabs, sorting and history support a copied local store", async t => {
  const path = join(tmpDir, "overview.json");
  const source = process.env.MOONPHASE_SNAPSHOT;
  if (source) copyFileSync(source, path);
  const store = source ? new MoonphaseStore(path) : seedSyntheticStore(path).store;
  if (source) {
    const ids = store.snapshot().projects.filter(p => !p.archived).slice(0, 8);
    store.setTracking(ids.map(p => ({ projectId:p.id, tracked:true })));
  }
  const before = store.snapshot();
  const { projectProgress, isProjectCompleted } = await import(repoUrl("client/progress.ts"));
  const trackedProgress = before.projects.filter(p => p.tracked && !p.archived).map(p => projectProgress(before, p));
  const activeCount = trackedProgress.filter(p => !isProjectCompleted(p)).length;
  const completedCount = trackedProgress.filter(p => isProjectCompleted(p)).length;
  assert.ok(activeCount > 0);
  const match = trackedProgress.find(p => !isProjectCompleted(p) && p.percent !== null)?.project ?? trackedProgress[0].project;
  const panel = await openMountedPage(t, { store, mode: "workspace-panel", viewport: {width: 400, height: 860},
    workspace: { id: "ws-moonphase", projectId: match.paseoProjectId, projectRootPath: match.rootPath, directory: match.rootPath } });
  await panel.getByText(match.name, {exact: true}).first().waitFor({timeout: 3000});
  await verifyReader(panel, "05-workspace");
  const panelLight = await openMountedPage(t, { store, mode: "workspace-panel", themeName: "light", viewport: {width: 400, height: 860},
    workspace: { id: "ws-moonphase", projectId: match.paseoProjectId, projectRootPath: match.rootPath, directory: match.rootPath } });
  await panelLight.getByText(match.name, {exact: true}).first().waitFor({timeout: 3000});
  await verifyReader(panelLight, "20-workspace-light");
  for (const [width, height, themeName, name, square] of [
    [1440, 900, "dark", "01-overview-dark", false],
    [1200, 850, "light", "02-overview-light", false],
    [1440, 900, "dark", "21-fanframe-square-dark", true],
    [1200, 850, "light", "22-fanframe-square-light", true],
    [390, 844, "dark", "03-mobile", false],
  ]) {
    const page = await openMountedPage(t, { store, themeName, viewport: {width, height}, compact: width < 830, square, params:width >= 800 ? {projectId:match.id} : {} });
    const rows = page.locator('[data-testid^="project-row-"]');
    await rows.first().waitFor();
    assert.equal(await rows.count(), activeCount);
    if (width >= 800) await page.getByTestId("history-" + match.id).waitFor();
    await verifyReader(page, name);
    await rows.last().scrollIntoViewIfNeeded();
    assert.ok((await rows.last().boundingBox()).y < height);
    if (width === 1200 && !square && !source && completedCount > 0) {
      await page.getByTestId("tab-completed").click();
      assert.equal(await rows.count(), completedCount);
      await verifyReader(page, "26-completed-tab-light");
      await page.getByTestId("tab-active").click();
      assert.equal(await rows.count(), activeCount);
    }
    await page.getByTestId("project-row-" + match.id).click();
    await page.mouse.move(1, 1);
    await page.getByTestId("history-" + match.id).waitFor();
    if (width === 390) {
      await verifyReader(page, "04-mobile-timeline");
      if (!source) {
        await page.getByText("项目计划", {exact:true}).click();
        await page.getByText("跨项目趋势图与月度时间线", {exact:true}).waitFor();
        await page.getByText("项目计划", {exact:true}).click();
      }
      await page.getByRole("button", {name:"返回项目列表"}).click();
      await rows.first().waitFor();
    }
    if (width === 1440 && !square && !source) {
      // Verify static vs hover vs expanded 0px drift on timeline event row
      const event = page.locator('[data-testid^="event-"]').first();
      const eventId = (await event.getAttribute("data-testid")).replace(/^event-/, "");
      const titleEl = page.getByTestId("tl-title-" + eventId);
      const rightEl = page.getByTestId("tl-right-" + eventId);
      await page.mouse.move(0, 0);
      const staticBox = await event.boundingBox();
      const staticTitle = await titleEl.boundingBox();
      const staticRight = await rightEl.boundingBox();
      await event.hover();
      const hoverBox = await event.boundingBox();
      const hoverTitle = await titleEl.boundingBox();
      const hoverRight = await rightEl.boundingBox();
      assert.ok(Math.abs(staticBox.x - hoverBox.x) < 0.5 && Math.abs(staticBox.width - hoverBox.width) < 0.5);
      assert.ok(Math.abs(staticTitle.x - hoverTitle.x) < 0.5);
      assert.ok(Math.abs((staticRight.x + staticRight.width) - (hoverRight.x + hoverRight.width)) < 0.5);

      await event.click();
      await page.getByText(/在深浅两种主题/).waitFor();
      const expandedBox = await event.boundingBox();
      const expandedTitle = await titleEl.boundingBox();
      const expandedRight = await rightEl.boundingBox();
      assert.ok(Math.abs(staticBox.x - expandedBox.x) < 0.5 && Math.abs(staticBox.width - expandedBox.width) < 0.5);
      assert.ok(Math.abs(staticTitle.x - expandedTitle.x) < 0.5);
      assert.ok(Math.abs((staticRight.x + staticRight.width) - (expandedRight.x + expandedRight.width)) < 0.5);
      await page.mouse.move(0, 0);
      await verifyReader(page, "07-expanded");
      await event.press("Enter");
      await page.getByPlaceholder("查找记录").fill("本地保存");
      assert.equal(await page.locator('[data-testid^="event-"]').count(), 1);
      await page.getByPlaceholder("查找记录").fill("查无此项");
      await page.getByText("没有匹配的记录").waitFor();
      await page.getByPlaceholder("查找记录").fill("");
      await page.getByRole("button",{name:/星穹分镜工作流/}).click();
      await page.getByText("遇到困难", {exact:true}).first().waitFor();
      await page.mouse.move(0,0);
      await verifyReader(page, "08-switch");

      // Test sorting modes and direction toggling in Active tab
      const rowNames = async () =>
        page.locator('[data-testid^="row-head-"]').evaluateAll((els) =>
          els.map((el) => el.querySelector(":scope > span")?.textContent?.trim() ?? el.textContent?.trim()),
        );
      await page.getByTestId("sort-progress").click();
      assert.deepEqual(await rowNames(), ["月相仪 · Moonphase", "星穹分镜工作流", "离线文献索引器", "声纹工坊实验"]);
      await page.getByTestId("sort-direction").click();
      assert.deepEqual(await rowNames(), ["声纹工坊实验", "离线文献索引器", "星穹分镜工作流", "月相仪 · Moonphase"]);
      await verifyReader(page, "27-sort-progress-asc");

      await page.getByTestId("sort-name").click();
      const ascNames = await rowNames();
      await verifyReader(page, "28-sort-name-asc");
      await page.getByTestId("sort-direction").click();
      const descNames = await rowNames();
      assert.deepEqual(descNames, ascNames.slice().reverse());

      // Reset to recent desc and verify Completed tab
      await page.getByTestId("sort-recent").click();
      await page.getByTestId("tab-completed").click();
      assert.equal(await rows.count(), completedCount);
      assert.deepEqual(await rowNames(), ["繁界主题与阅读分层", "夜航日志归档器"]);
      await verifyReader(page, "25-completed-tab-dark");
    }
  }
  assert.deepEqual(store.snapshot(), before);
  console.log("Read-only snapshot verified", activeCount, completedCount, before.entries.length, before.milestones.length);
});

test("Empty active tab offers switching directly to completed tab", async t => {
  const store = new MoonphaseStore(join(tmpDir, "all-done.json"));
  const { project } = store.upsertProject({ name: "已收官项目", tracked: true, progress: 100, phase: "full_moon" });
  store.logProgress({ projectId: project.id, title: "完成全部交付", progressAfter: 100, phaseAfter: "full_moon", occurredAt: "2026-12-15T10:00:00Z" });
  const page = await openMountedPage(t, { store, viewport: { width: 1200, height: 800 } });
  await page.getByTestId("moonphase-tab-empty").waitFor();
  assert.equal(await page.locator('[data-testid^="project-row-"]').count(), 0);
  await page.getByTestId("switch-other-tab").click();
  await page.getByTestId("project-row-" + project.id).waitFor();
  assert.equal(await page.getByTestId("tab-completed").getAttribute("aria-selected"), "true");
  await assertStaticAlignment(page);
  await assertZeroOverflowAndNoOutline(page);
  store.dispose();
});

test("Tracking choices persist across screens, keyboard, cancellation and Agent writes", async t => {
  const {store,pMoon,pStage} = seedSyntheticStore(join(tmpDir,"choices.json"));
  const initial = store.syncProjects([{name:"星图手册", paseoProjectId:"atlas", rootPath:"D:/Atlas"}]).state;
  const page = await openMountedPage(t, {store});
  const pick = page.getByTestId("manage-projects-button");
  const moon = page.getByTestId("choice-" + pMoon.id);
  const submit = page.getByText("保存选择");
  const rows = page.locator('[data-testid^="project-row-"]');
  const shot = async name => {
    await page.mouse.move(1,1);
    if (shotsDir) await page.screenshot({path:join(shotsDir, name + ".png")});
  };
  await pick.click();
  await moon.click();
  await page.getByText("取消",{exact:true}).click();
  assert.deepEqual(store.snapshot(), initial);
  await pick.click();
  await moon.press("Space");
  const search = page.getByPlaceholder("按名称或路径查找");
  await search.fill("Atlas");
  await page.getByRole("checkbox").click();
  await search.fill("");
  await shot("09-manage");
  const lightManage = await openMountedPage(t, { store, themeName: "light", viewport: { width: 1200, height: 850 } });
  await lightManage.getByTestId("manage-projects-button").click();
  await lightManage.getByTestId("choice-" + pMoon.id).waitFor();
  await lightManage.mouse.move(1, 1);
  if (shotsDir) await lightManage.screenshot({ path: join(shotsDir, "19-manage-light.png"), animations: "disabled" });
  await assertZeroOverflowAndNoOutline(lightManage);
  const a = await page.getByRole("button",{name:"取消"}).boundingBox();
  const b = await page.getByRole("button",{name:"保存选择"}).boundingBox();
  assert.ok(Math.abs(a.width-b.width) < 1 && Math.abs(a.x+a.width+10-b.x)<1);
  await page.evaluate(() => {
    const rpc = window.__moonphaseRpc;
    window.__moonphaseRpc = (method,input) => {
      if (method !== "moonphase.projects.track") return rpc(method,input);
      window.__moonphaseRpc = rpc;
      return Promise.reject(new Error("offline"));
    };
  });
  await submit.click();
  await page.getByText("未能保存，请重试。").waitFor();
  assert.deepEqual(store.snapshot(),initial);
  await submit.click();
  await page.getByText("星图手册",{exact:true}).first().waitFor();
  assert.equal(await page.getByTestId("project-row-" + pMoon.id).count(),0);
  assert.equal(await rows.count(),4);
  await shot("10-selection");
  const {createMoonphaseAgentTools} = await import(repoUrl("server/agent-tools.ts"));
  const tool = createMoonphaseAgentTools(store).find(t => t.name === "moonphase_upsert_project");
  const toggle = (p, tracked) => tool.execute({name:p.name,projectId:p.id, tracked},{agent:{id:"test"}});
  await toggle(pMoon,true);
  await toggle(pStage,false);
  await page.getByTestId("project-row-" + pMoon.id).waitFor();
  await page.getByTestId("project-row-" + pStage.id).waitFor({state:"detached"});
  await page.getByTestId("project-row-" + pMoon.id).click();
  await page.getByTestId("history-" + pMoon.id).waitFor();
  await shot("11-agent");
  await page.setViewportSize({width:360,height:780});
  await page.getByRole("button",{name:"返回项目列表"}).waitFor();
  await pick.click();
  await moon.click();
  await shot("12-mobile-manage");
  await submit.click();
  await rows.first().waitFor();
  const panel = await openMountedPage(t, {store, mode:"workspace-panel",viewport:{width:360,height:640}});
  await panel.getByText(/尚未跟踪此项目/).waitFor();
  await verifyReader(panel, "13-workspace-untracked");
  const persisted = new MoonphaseStore(initial.storagePath);
  assert.equal(persisted.snapshot().projects.find(p => p.id===pMoon.id).tracked,false);
  assert.deepEqual(persisted.snapshot().entries,initial.entries);
  assert.deepEqual(persisted.snapshot().milestones,initial.milestones);
  persisted.dispose();
});

test("Long timelines retain the current project across background updates and search older records", async t => {
  const store = new MoonphaseStore(join(tmpDir,"long.json"));
  const {project} = store.upsertProject({name:"月相仪", tracked:true});
  const other = store.upsertProject({name:"声纹工坊", tracked:true}).project;
  for (let i=0; i<51; i++) {
    store.logProgress({projectId:project.id, title:"记录第" + (i+1) + "项",
      occurredAt:new Date(Date.UTC(2026,9,1+i)).toISOString()});
  }
  const page = await openMountedPage(t, {store,viewport:{width:1000,height:680}});
  const more = page.getByText("查看更早记录");
  await more.waitFor();
  store.logProgress({projectId:other.id, title:"新进展",occurredAt:"2026-12-17"});
  await page.getByText("新进展",{exact:true}).waitFor();
  const oldest = page.getByText("记录第1项",{exact:true});
  assert.equal(await oldest.count(),0);
  await more.click();
  await oldest.scrollIntoViewIfNeeded();
  await page.getByPlaceholder("查找记录").fill("第1项");
  await oldest.waitFor();
  assert.equal(await more.count(),0);
  assert.equal(await page.getByTestId("history-"+project.id).count(),1);
});

test("Project rows show each status once and keep specific updates", async t => {
  const store = new MoonphaseStore(join(tmpDir, "row-status.json"));
  t.after(() => store.dispose());
  const cases = [
    ["天文观测站夜间自动校准与星图拼接工具", "", "完成首轮校准", { title: "完成首轮校准", progressAfter: 75 }],
    ["星图编辑器", "有动态", "新增图层预览", { title: "feat: 新增图层预览", source: "git" }],
    ["systemautorun", "有动态", "", { title: "代码推进（2 次提交）：chore: tidy config", source: "git" }],
    ["shadowstarter", "有动态", "", { title: "有动态" }],
    ["发布工具", "遇到困难", "", { title: "遇到困难", kind: "blocker" }],
    ["签名服务", "遇到困难", "缺少签名证书", { title: "遇到困难：缺少签名证书", kind: "blocker", progressAfter: 50 }],
    ["旧版客户端", "已暂停", "", { title: "已暂停", phaseAfter: "waning" }],
    ["观测日志", "暂无记录", "", null],
  ];
  const rows = cases.map(([name, status, summary, entry], index) => {
    const { project } = store.upsertProject({ name, tracked: true, summary: entry ? "" : status });
    if (entry) store.logProgress({
      projectId: project.id, ...entry, occurredAt: new Date(FIXED_NOW.getTime() - index * 60000).toISOString(),
    });
    return { id: project.id, expected: name + summary + status, date: entry ? "今天" : "" };
  });

  for (const [size, width, height] of [["wide", 1200, 850], ["narrow", 390, 844]]) {
    for (const themeName of ["dark", "light"]) {
      const page = await openMountedPage(t, { store, themeName, viewport: { width, height } });
      for (const { id, expected, date } of rows) {
        const row = page.getByTestId("project-row-" + id);
        assert.equal((await row.innerText()).replace(/\s/g, ""), expected + date);
        assert.deepEqual(await page.getByTestId("row-date-" + id).allInnerTexts(), date ? [date] : []);
      }
      await verifyReader(page, `row-status-${size}-${themeName}`);
    }
  }
});

test("Timeline disclosures run once and keep meaningful statuses", async t => {
  const { store, pMoon } = seedSyntheticStore(join(tmpDir, "motion.json"));
  // Add an activity-only project ("有动态") to verify meaningful status text is preserved without phase names
  const { project: pAct } = store.upsertProject({
    tracked: true,
    name: "星图脉动实验",
    summary: "只同步代码动态，尚未设置比例",
    phase: "new_moon",
    progress: 0,
  });
  store.logProgress({
    projectId: pAct.id,
    title: "推送初始结构",
    source: "git",
    occurredAt: "2026-12-16T18:00:00.000Z",
  });

  const page = await openMountedPage(t, {
    store,
    themeName: "light",
    viewport: { width: 1200, height: 850 },
    reducedMotion: "no-preference",
    params: { projectId: pMoon.id },
  });
  await page.getByTestId("history-" + pMoon.id).waitFor();

  // Verify "有动态" stays visible on the activity-only row without "新月"
  const actRowText = await page.getByTestId("project-row-" + pAct.id).innerText();
  assert.match(actRowText, /有动态/);
  assert.doesNotMatch(actRowText, /新月|进行中/);

  // Verify hero diamond emblem SVG (and brand square icon when opening Manage projects)
  const iconCheck = await page.evaluate(() => {
    const heroSvg = document.querySelector('[data-testid="hero-phase-emblem"] svg');
    return {
      hasHeroDiamond: Boolean(heroSvg?.querySelector('path[d*="L53.5 28"]')),
      hasDeprecatedTopbar: Boolean(document.querySelector('[data-testid="moonphase-topbar"]')),
    };
  });
  assert.equal(iconCheck.hasHeroDiamond, true, "Hero moon phase icon must be framed in a diamond ornament");
  assert.equal(iconCheck.hasDeprecatedTopbar, false, "Deprecated topbar with total count must not render");
  await page.getByTestId("manage-projects-button").click();
  await page.getByTestId("manage-title").waitFor();
  const hasBrandSquare = await page.evaluate(() => Boolean(document.querySelector('[data-testid="manage-brand-icon"] svg rect')));
  assert.equal(hasBrandSquare, true, "Plugin icon must have outer square rect frame");
  await page.getByText("取消", { exact: true }).click();
  await page.getByTestId("history-" + pMoon.id).waitFor();

  await checkDisclosure(page, "timeline");
});

// Observe the whole panel for longer than the original 200ms + host replay.
// Looking only at the detail misses a second drawer after the detail disappears.
async function traceToggle(trigger, ids) {
  await trigger.evaluate((button, { panel, detail, chevron }) => {
    const byId = id => document.querySelector('[data-testid="' + id + '"]');
    const container = byId(panel);
    const node = byId(detail);
    const arrow = byId(chevron);
    window.toggleTrace = new Promise(resolve => {
      button.addEventListener("click", () => {
        const start = performance.now();
        const events = [];
        const frames = [];
        const controller = new AbortController();
        for (const type of ["transitionrun", "transitionend", "transitioncancel"]) {
          container.addEventListener(type, e => {
            if (e.target === node || (e.target === arrow && e.propertyName === "transform")) {
              events.push([e.type, e.propertyName]);
            }
          }, { signal: controller.signal });
        }
        function sample() {
          const elapsed = performance.now() - start;
          frames.push({
            h: container.getBoundingClientRect().height,
            opacity: node ? Number(getComputedStyle(node).opacity) : 0,
          });
          if (elapsed < 540) return requestAnimationFrame(sample);
          controller.abort();
          resolve({
            frames, events,
            stable: Boolean(node && node === byId(detail)),
            hidden: node && getComputedStyle(node).visibility === "hidden",
          });
        }
        sample();
      }, { once: true, capture: true });
    });
  }, ids);
  await trigger.click({ position: { x: 32, y: 16 } });
  return trigger.page().evaluate(() => window.toggleTrace);
}

async function checkDisclosure(page, kind) {
  const plan = kind === "plan";
  const trigger = plan ? page.getByTestId("steps-toggle") : page.locator('[data-testid^="event-"]').first();
  const id = await trigger.getAttribute("data-testid");
  const ids = plan
    ? { panel: "steps-panel", detail: "steps-collapsible", chevron: "steps-chevron" }
    : { panel: id, detail: id.replace("event-", "tl-detail-"), chevron: id.replace("event-", "tl-chevron-") };
  const detail = page.getByTestId(ids.detail);
  const panel = page.getByTestId(ids.panel);
  const closed = (await panel.boundingBox()).height;
  const expand = await traceToggle(trigger, ids);
  const full = (await panel.boundingBox()).height;
  assert.ok(full > closed + 16);
  const timing = await detail.evaluate(el => {
    const cs = getComputedStyle(el);
    return [cs.transitionDuration, cs.transitionTimingFunction];
  });
  assert.deepEqual(timing, ["0.2s", "cubic-bezier(0.4, 0, 0.2, 1)"]);
  const collapse = await traceToggle(trigger, ids);
  if (!plan) {
    const clamp = await trigger.locator('[data-testid^="tl-title-"]').evaluate(el => getComputedStyle(el).webkitLineClamp);
    assert.equal(clamp, "2", "restore the two-line ellipsis after collapsing");
  }
  for (const [trace, direction] of [[expand, 1], [collapse, -1]]) {
    const { frames, events } = trace;
    const label = kind + (direction === 1 ? " expand" : " collapse");
    assert.ok(trace.stable, label + " must not add/remove a panel that host motion can replay");
    assert.equal(trace.hidden, direction === -1);
    for (const property of ["grid-template-rows", "opacity", "transform"]) {
      assert.deepEqual(events.filter(e => e[1] === property).map(e => e[0]),
        ["transitionrun", "transitionend"], label + " " + property);
    }
    for (const [i, frame] of frames.entries()) {
      if (i) assert.ok((frame.h - frames[i - 1].h) * direction >= -0.5, label + " reversed at frame " + i);
      // Also catches an early title clamp or an opacity jump before height starts moving.
      assert.ok(Math.abs(frame.h - (closed + frame.opacity * (full - closed))) < 1.5,
        label + " out of sync at " + JSON.stringify(frame));
    }
    assert.equal(frames.at(-1).h, direction === 1 ? full : closed);
  }

  // Seek each in-flight transition before reversing it. This exercises intermediate
  // geometry even when a busy browser skips an entire 200ms between painted frames.
  const samples = await trigger.evaluate(async (button, detailId) => {
    const body = document.querySelector('[data-testid="' + detailId + '"]');
    const heights = [body.getBoundingClientRect().height];
    for (let i = 0; i < 3; i++) {
      button.click();
      await Promise.resolve();
      for (const animation of body.getAnimations()) {
        animation.currentTime = animation.effect.getTiming().duration / 2;
      }
      heights.push(body.getBoundingClientRect().height);
    }
    return heights;
  }, ids.detail);
  const [zero, opening, closing, reopening] = samples;
  assert.ok(zero === 0 && opening > closing && closing > 0 && reopening > closing,
    "expect continuous mid-flight reversals, got " + samples);
  await panel.evaluate(el => Promise.all(el.getAnimations({ subtree: true }).map(a => a.finished)));
  assert.equal(await trigger.getAttribute("aria-expanded"), "true");
  assert.equal((await panel.boundingBox()).height, full, "last click must win");
  await trigger.click({ position: { x: 32, y: 16 } });
  await detail.waitFor({ state: "hidden" });
  assert.equal((await panel.boundingBox()).height, closed);
}

test("Compact and workspace disclosures run once, including long titles and reduced motion", async t => {
  const { store, pMoon } = seedSyntheticStore(join(tmpDir, "workspace-motion.json"));
  store.logProgress({
    projectId: pMoon.id,
    title: "验证长标题收起时不会跳动，连续多行文字覆盖时间线详情展开收起过程，箭头和全文一起平滑移动。".repeat(2),
    detail: "保持每一行的高度平稳，直到动画结束。",
    occurredAt: "2026-12-17T09:15:00Z",
  });
  for (const mode of ["screen", "workspace-panel"]) {
    const page = await openMountedPage(t, {
      store, mode, compact: true, viewport: { width: 390, height: 844 }, reducedMotion: "no-preference",
    });
    if (mode === "screen") await page.getByTestId("project-row-" + pMoon.id).click();
    await checkDisclosure(page, "plan");
    await checkDisclosure(page, "timeline");

    await page.emulateMedia({ reducedMotion: "reduce" });
    for (const button of [page.getByTestId("steps-toggle"), page.locator('[data-testid^="event-"]').first()]) {
      const result = await button.evaluate(async el => {
        const panel = el.dataset.testid === "steps-toggle" ? el.parentElement : el;
        const states = [];
        for (let i = 0; i < 2; i++) {
          el.click();
          await new Promise(resolve => requestAnimationFrame(resolve));
          const body = panel.querySelector('[data-testid="steps-collapsible"], [data-testid^="tl-detail-"]');
          states.push([body.getBoundingClientRect().height > 0, panel.getAnimations({ subtree: true })
            .some(a => ["grid-template-rows", "height", "opacity", "transform"].includes(a.transitionProperty))]);
        }
        return states;
      });
      assert.deepEqual(result, [[true, false], [false, false]]);
    }
  }
});
