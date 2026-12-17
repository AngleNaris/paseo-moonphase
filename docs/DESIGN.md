# 月相仪 · Moonphase (`paseo-moonphase`) 设计方案

> 当前版本按项目组织时间线，用户或助手可选择自动跟踪的项目。下文记录最初的数据模型和旧版交互，现行界面与采集规则见 [当前设计](../kfl-spec.md)。

## 1. 背景与定位

在 Paseo 日常多项目并行开发中，侧栏和「观星台 · Stargaze」擅长承接**当下会话与实时待处理事件**，但工作区归档或跨周/跨月切换之后，缺乏一个能够跨越数周、数月乃至全年的**项目级长期进度账本与趋势视图**。

**月相仪 · Moonphase** 定位于 Paseo 的**跨项目长期进度观测与记录插件**：
- **与观星台（`paseo-watch`）互补**：观星台关注分钟/小时级的实时对话与审批；月相仪关注周/月/季度级的项目成熟度、里程碑演进、长期推进节律与沉寂提醒。
- **与繁界（`paseo-fanframe`）协调**：完全复用宿主 `theme.colors` 与 `theme.fontSize`，在繁界深/浅色与 Paseo 原生深/浅色主题下自动契合。

## 2. 领域模型与数据持久化

### 2.1 核心实体（`shared/contracts.ts`）

| 实体 | 职责 | 关键字段 |
| --- | --- | --- |
| `MoonProject` | 被追踪的长期项目（可自动关联 Paseo 项目，也可手动建立/在工作区归档后独立延续） | `id`, `name`, `paseoProjectId?`, `rootPath?`, `phase`, `progress` (0–100), `progressMode` (`"milestones"` \| `"manual"`), `summary`, `targetDate?`, `archived`, `createdAt`, `updatedAt`, `lastProgressAt` |
| `MoonMilestone` | 项目阶段性里程碑 | `id`, `projectId`, `title`, `status` (`"planned"` \| `"in_progress"` \| `"done"`), `targetDate?`, `completedAt?`, `order`, `createdAt`, `updatedAt` |
| `MoonProgressEntry` | 不可篡改语义的长期进度时间线记录 | `id`, `projectId`, `kind` (`"checkpoint"` \| `"milestone"` \| `"phase_change"` \| `"blocker"` \| `"decision"`), `title`, `detail?`, `progressAfter?`, `progressDelta?`, `phaseBefore?`, `phaseAfter?`, `milestoneId?`, `source` (`"manual"` \| `"slash"` \| `"agent"` \| `"system"`), `workspaceId?`, `occurredAt`, `createdAt` |
| `MoonSnapshot` | 按日收敛的进度走势点，驱动 30天 / 90天 / 180天 / 全部 进度曲线 | `date` (`YYYY-MM-DD`), `projectId`, `progress` (0–100), `phase`, `note?` |
| `MoonDailyPulse` | 被动捕获的按日活跃脉冲（聚合计数，避免原始回合刷屏） | `date` (`YYYY-MM-DD`), `projectId`, `turns`, `workspacesCreated` |

### 2.2 六阶月相语义

| 枚举 | 中文名 | 英文名 | 语义说明 |
| --- | --- | --- | --- |
| `new_moon` | 新月 · 立项 | New Moon · Kickoff | 构想、调研与范围确立（默认 0–15%） |
| `waxing_crescent` | 娥眉 · 搭建 | Waxing Crescent · Setup | 骨架、原型与基础设施搭建（16–40%） |
| `first_quarter` | 上弦 · 推进 | First Quarter · Building | 核心功能持续开发与联调（41–70%） |
| `waxing_gibbous` | 盈凸 · 收口 | Waxing Gibbous · Polishing | 验收、打磨、性能与边界修复（71–95%） |
| `full_moon` | 满月 · 交付 | Full Moon · Shipped | 阶段交付完成或已上线（100%） |
| `waning` | 休眠 · 搁置 | Resting · Paused | 主动暂停/搁置，不触发「久未推进」告警 |

### 2.3 持久化与容错（`server/store.ts`）

- 存储路径：`~/.paseo/plugin-data/<pluginId>/moonphase-store.json`（通过 `PASEO_HOME` / `os.homedir()` + `PASEO_PLUGIN_ID` 解析，与 `paseo-watch` 一致）。
- 原子落盘：写入同目录临时文件后调用 Windows 安全的重试原子替换 `replaceAtomicFile`；启动加载时经 Zod 严格校验 `schemaVersion: 1`，若遇到损坏 JSON 自动备份为 `.corrupt.<timestamp>.bak` 并降级为空状态，同时向 UI 暴露可读 `storageError`（绝不静默丢数据）。
- 实时多端同步：服务端维护递增 `seq` 与事件订阅 `moonphase.events`（`defineSubscription`），任意客户端/斜杠命令/Agent 工具写入后实时广播至所有打开的月相仪视图与工作区面板。
- 备份与复盘：支持完整 JSON 导出/导入（含 Zod 校验与合并/覆盖选项）及按时间范围导出 Markdown 长期复盘报告。

## 3. Paseo 插件接入点

| 接入点 | 入口 ID / 名称 | 作用 |
| --- | --- | --- |
| 主页面 (`addScreen`) | `moonphase` | 跨项目总览（推进节律热力图 + 进度走势图 + 项目月相列表）、跨项目长期时间线、单项目深度详情（走势 + 里程碑 + 专属时间线） |
| 侧栏入口 (`addSidebarHeaderItem`) | `moonphase-nav` | 自定义矢量月相徽记 `MOONPHASE_SVG_ICON`，点击进入主页面；仅在存在超期「久未推进」项目时显示克制数字角标 |
| 工作区面板 (`addWorkspacePanel`) | `moonphase-workspace` | 位于 `workspace` 与 `explorer`；自动匹配当前工作区所属项目，支持快速记录进展、勾选里程碑并一键跳转全景视图 |
| 工作区行徽标 (`addWorkspaceRowBadgeItem`) | `moonphase-row-badge` | 在已追踪项目的工作区副行轻量展示当前月相与百分比（如 `上弦 65%`），未追踪或关闭开关时返回 `null` |
| 命令面板 (`addCommandCenterItem`) | `open-moonphase`, `open-moonphase-panel` | 全局打开月相仪 / 工作区内打开月相进度面板 |
| 斜杠命令 (`addSlashCommand`) | `/moon <进展摘要> [NN%] [#milestone\|#blocker\|#decision]` | 在工作区输入框零 Token 消耗快速记录一条进度并持久化 |
| 设置页 (`addSettingsScreen` + `defineSettings`) | `moonphase-settings` (`scope: "host"`) | 默认观察周期、久未推进天数阈值、自动同步 Paseo 项目、被动记录日活跃脉冲、工作区角标开关、智能体工具开关、备份/复盘导出 |
| 生命周期钩子 (`addHook`) | `workspace.create.after`, `agent.turn.after`, `agent.open.before` | 被动汇总按日活跃脉冲（零 LLM 开销），按开关向非后台会话注入 `moonphase_get_progress` 与 `moonphase_log_progress` 工具 |

## 4. AI 写入路径与自动化更新闭环（v0.2.0）

为彻底避免“靠人手动填表导致长期荒废”，月相仪提供 **5 条 AI 写入路径 + 4 层自动更新与防错机制**：

### 4.1 AI 写入路径

1. **Paseo 原生插件工具（`agent.open.before` → `request.tools`）**：
   - 自动注入所有非后台、支持 `tools` 的交互式会话（含**观星 Bot** 与各项目代理），并尊重 `request.capabilities.disabledTools`。
   - 暴露 6 个幂等工具：`moonphase_get_progress`、`moonphase_log_progress`、`moonphase_upsert_milestone`、`moonphase_upsert_project`、`moonphase_sync_signals`、`moonphase_review_proposal`。
   - 全部写工具支持 `projectId` / `paseoProjectId` / `projectName` / `rootPath` 显式寻址（解决观星 Bot 位于独立工作区、需要跨项目写入的问题），并支持 `dedupeKey` 幂等去重与 `evidence` 来源留痕。
2. **标准 stdio MCP Server（`bin/moonphase-mcp.mjs`）**：
   - 零外部依赖，支持标准 NDJSON 与 `Content-Length` 两种 JSON-RPC 2.0 帧格式，暴露与原生插件完全一致的 6 个工具。
   - 一方面作为 Paseo `agent.open.before` 当 `capabilities.tools === false && capabilities.mcpServers === true` 时的自动回退通道；另一方面可被任何外部 MCP 客户端（Antigravity、Claude Code、Codex、Cursor 等）直接挂载写入同一本地账本。
3. **独立零依赖 CLI（`bin/moonphase-cli.mjs`）**：
   - 供脚本、Git `post-commit` 钩子或仅有终端权限的代理调用（`get` / `log` / `milestone` / `project` / `sync` / `proposal`，支持 `--dedupe-key` 与 `--json`）。
   - `MoonphaseStore` 读写前自动比对文件 `mtimeMs:size` 并监听目录变化，守护进程、外部 MCP 与 CLI 共享同一原子落盘文件而互不覆盖，写入即时同步到 Paseo 界面。
4. **工作区斜杠命令 `/moon`**：
   - 零模型消耗支持 `/moon <进展摘要> [NN%] [#里程碑|#阻碍|#决策]`、`/moon ms <里程碑名称>`、`/moon sync`。
5. **回合完工自动提取（`agent.turn.after`）**：
   - 针对未主动调用月相仪工具的会话，默认以 `propose` 模式识别显式标记 `[[moonphase: ...]]` 或实质性完工摘要并送入「待确认进展箱」；也可切换为 `auto` 自动直写或 `off` 关闭。

### 4.2 进度有效更新与防错保障

- **Git 真实信号扫描（`server/git-scanner.ts`）**：零模型消耗扫描项目近 180 天提交与版本标签（`v*`/`release*`），汇总为按日提交脉冲、版本里程碑与按日高信号摘要，更新 `lastProgressAt`（防止活跃仓库被误判为「久未推进」），通过 `git:tag:*` 与 `git:day:*` 严格幂等去重。
- **Starcode 账本只读同步（`server/starcode-scanner.ts`）**：若项目存在 `.starcode/local/project-progress/cache.json`，只读映射任务为里程碑（`externalRef: "starcode:task:<id>"`）并同步决策与演进记录，绝不改写原 `.starcode/` 文件。
- **定时巡检与温和提醒（`server/scheduler.ts`）**：按可配置周期（默认 30 分钟）后台增量同步 Git / Starcode 信号；可选开启「久未推进通知提醒」（默认关闭，同项目 7 天冷却期，避免打扰）。
- **防重复与人工可纠错**：所有自动写入携带来源标签（`AI 写入` / `Git` / `Starcode` / `会话捕获` / `/moon`）与 `dedupeKey`；时间线任意条目支持一键「修正记录」或删除；提议箱支持「采纳」「修改后采纳」与「忽略」（忽略后记录 `dismissedDedupeKeys`，永不反复弹出）。

## 5. 跨平台与边界约束

- `index.client.tsx` 与 `client/` 严格仅使用 React Native 原语（`View`, `Text`, `Pressable`, `TextInput`, `ScrollView`）与 `@getpaseo/plugin/client(/ui)`，禁止 HTML 标签、`className`、`onClick` 与 `node:*` / `server/` 引用；任何 Web 专属辅助（如文件下载/焦点防框）隔离在 `client/web.ts` 并以 `Platform.OS === "web"` 门控。
- `index.server.ts` 与 `server/` 禁止引用 `client/`、`react`、`react-native`，且通过 `PluginHandlerContext["paseo"]` 推导 `PaseoApi` 类型，避免直接依赖 `@getpaseo/client`。
- `shared/` 仅包含 Zod 契约、月相语义计算与纯函数工具。
