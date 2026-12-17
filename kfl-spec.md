# KFL Visual & Interaction Spec — 月相仪 · Moonphase (`paseo-moonphase`)

## 1. Scope & Visual Path

- **Mode**: Build (v0.1.0 initial plugin UI + v0.2.0 Pending Proposals Inbox, Entry Correction Modal & Automated Signal Capture Settings)
- **Visual Path**: **Inherit** — strictly inherits Paseo host theme tokens (`theme.colors.*` + `theme.fontSize.*`) and FanFrame/Paseo dark & light surface grammar. No standalone visual system or decorative marketing shell.
- **Target Platforms**: Paseo Desktop / Web (wide `1440×900`, standard `1200×800`, compact/narrow `480×860`), plus cross-platform React Native compatibility (iOS / Android layout via `layout.compact`).
- **UI Languages**: Simplified Chinese (`zh-CN`) and English (`en`) via `defineTranslations`.

## 2. Visual Intent, Hierarchy & Anti-Slop Contract

- **Primary Task**: Understand long-horizon progress across all projects at a glance (which projects moved, which stalled, how completion evolved over 30d/90d/180d/all), inspect a project's milestones and trajectory, and record a new checkpoint in under 5 seconds.
- **Color Roles (`COL-1`–`COL-4`)**:
  - Canvas: `theme.colors.surface0`
  - Structural surfaces / cards / chart frames: `theme.colors.surface1` / `theme.colors.surface2` with crisp `1px` `theme.colors.border`
  - Primary ink: `theme.colors.foreground`; secondary metadata: `theme.colors.foregroundMuted`
  - Active accent & progress fill: `theme.colors.accent` / `theme.colors.accentForeground`
  - Semantic status strictly reserved for real states: `statusSuccess` (shipped/milestone done), `statusWarning` (stagnant > threshold days), `statusDanger` (blocker / storage error). Zero decorative status dots (`STA-2`).
- **Copy Contract (`CON-6`, `CON-7`)**:
  - Restrained, domain-native wording (`总览`, `时间线`, `推进节律`, `进度走势`, `里程碑`, `记录进展`, `久未推进`).
  - Zero software-engineering jargon or system telemetry on primary screens.
- **Focus & Borders (`INT-2`, `INT-3`, `INT-3a`)**:
  - Zero browser/RNW `outline` or `box-shadow` focus rings (`outlineStyle: "none", outlineWidth: 0, boxShadow: "none"` on web).
  - Focus feedback uses restrained existing border/text/icon color shift only. No injected left accent stripes or ornamental underlines.

## 3. Action-Frequency Tiering (`MIN-7`)

| Region | Tier 1 (Persistent, max 2–3) | Tier 2 (Contextual / Hover 0px-shift) | Tier 3 (Overflow `⋯` / Modal / Settings) |
| --- | --- | --- | --- |
| Main Header | Primary `+ 记录进展`, Secondary `同步信号` / `同步项目` | — | `⋯` 菜单：`新建项目`、`同步真实信号`、`导出 Markdown 复盘`、`导出 JSON 备份`、`导入备份`、`显示已归档`、`插件设置` |
| Pending Proposals Inbox | `采纳` / `调整` / `忽略` inline on pending proposals (only shown when pending > 0) | — | `EditEntryModal` (调整并采纳进展提议) |
| Project Row | Click row → open Project Detail | Hover/focus reveals quick `+` checkpoint & `⋯` action trigger inside a fixed-width slot (`0px` shift); compact shows `⋯` | Project `⋯` modal/menu: `编辑项目`、`调整月相`、`打开工作区`、`归档/恢复`、`删除项目` |
| Timeline Row | Click project chip → Project Detail | Hover/focus reveals `编辑` + `删除` inside fixed slot (`0px` shift) | `EditEntryModal` (修正进展记录) |
| Modal Footer | Equal-width dedicated row (`ALN-22`): `取消` + primary submit | — | — |
| Workspace Panel | Primary `+ 记录进展`, Secondary `全景视图` | Milestone checkbox toggle inline + inline pending proposal `采纳` / `忽略` | Project link / quick phase selector |
| Settings Screen | General preferences + Automated Signal Capture (`会话捕获模式`、`Git 同步`、`Starcode 同步`、`同步周期`、`停滞提醒`) | — | Manual `立即同步真实信号` / `立即扫描 Paseo 项目` |

## 4. Reused Host Primitives (`REU-10`, `REU-11`)

- `@getpaseo/plugin/client/ui`: `Icon`, `Modal`, `ScrollView`, `SidebarRow`, `WorkspaceRowBadge`, `Loading`, `SettingsSection`, `SettingsCard`, `SettingsSwitch`, `SettingsSelect`, `SettingsInput`, `SettingsAction`, `useToast`.
- `react-native`: `View`, `Text`, `Pressable`, `TextInput`, `StyleSheet`, `Platform`.
- Glyph-grade custom SVG icons (`ICO-3`): `MOONPHASE_SVG_ICON` and 6 moon-phase geometric SVGs (`<= 4` primitives each, `viewBox="0 0 24 24"`, `currentColor`).

## 5. Verification Plan (`VER-1`, `VER-1a`, `VER-2`)

- **ENG**: `npm run typecheck`, `npm test`, dual-runtime `esbuild` bundle boundary audit, `rg` DOM-leak audit on `client/`.
- **DATA**: Real atomic JSON persistence, cold-reload hydration, corrupt-file backup recovery, cross-process `fs.watch` + `mtimeMs:size` synchronization, Git/Starcode read-only signal sync, turn extraction + `dedupeKey` idempotency, Proposal inbox accept/dismiss suppression, JSON import/export, Markdown report export, subscription push, standalone stdio MCP (`bin/moonphase-mcp.mjs`), CLI (`bin/moonphase-cli.mjs`), and slash/agent-tool execution.
- **VIS + FLOW**: Offline Playwright harness rendering the real React client components backed by a real in-process `MoonphaseStore` across:
  - Dark & Light themes (FanFrame Dark `#1c1e23` and FanFrame Light `#f7f8fa`)
  - Wide desktop (`1440×900`), standard desktop (`1200×800`), compact narrow (`480×860`), settings (`960×820`)
  - All primary views & states: Overview (pending proposals inbox + rhythm heatmap + trajectory chart + project list), Timeline (grouped by month + kind filter + source badges + entry edit/delete), Project Detail (project proposals + trajectory + milestone checklist + project timeline), Workspace Panel (inline proposal review + quick check-in), Settings Screen (general + automated signal capture), Log Progress Modal, Edit Entry / Review Proposal Modal, Overflow Menu, Empty State, and interactive mutations.
  - Screenshots (`01`–`09`) saved in non-hidden `docs/screenshots/` and inspected pixel-by-pixel.
