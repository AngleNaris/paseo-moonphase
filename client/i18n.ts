import { defineTranslations } from "@getpaseo/plugin/client";
import {
  MOON_PHASE_META,
  type MoonEntryKind,
  type MoonEntrySource,
  type MoonHorizon,
  type MoonPhase,
} from "../shared/moonphase";

export const moonphaseMessages = defineTranslations({
  resources: {
    en: {
      plugin: {
        title: "Moonphase",
        panelTitle: "Moonphase",
        rowBadgeTitle: "Project Phase",
        settingsTitle: "Moonphase",
        openOverviewCmd: "Open Moonphase observatory",
        openPanelCmd: "Open Moonphase workspace panel",
        slashDesc: "Record a long-term progress checkpoint for the current project",
        slashHint: "<summary> [NN%] [#milestone|#blocker|#decision]",
      },
      nav: {
        overview: "Overview",
        timeline: "Timeline",
        backToOverview: "Back to overview",
      },
      actions: {
        logProgress: "Log progress",
        syncProjects: "Sync projects",
        syncing: "Syncing...",
        newProject: "New project",
        more: "More actions",
        edit: "Edit project",
        archive: "Archive project",
        unarchive: "Restore project",
        delete: "Delete",
        cancel: "Cancel",
        save: "Save",
        saveEntry: "Save entry",
        openWorkspace: "Open workspace",
        openFullView: "Open observatory",
        exportMarkdown: "Export Markdown review",
        exportJson: "Export JSON backup",
        importBackup: "Import backup",
        toggleArchived: "Show archived",
        hideArchived: "Hide archived",
        openSettings: "Plugin settings",
        trackWorkspace: "Track this project in Moonphase",
        addMilestone: "Add milestone",
        clearFilter: "Clear filter",
      },
      horizon: {
        "30d": "30D",
        "90d": "90D",
        "180d": "6M",
        all: "All",
      },
      filter: {
        all: "All",
        active: "Active",
        stagnant: "Quiet",
        shipped: "Shipped",
        paused: "Paused",
        searchPlaceholder: "Filter projects...",
      },
      charts: {
        rhythmTitle: "Progress Rhythm",
        trajectoryTitle: "Progress Trajectory",
        less: "Less",
        more: "More",
        noTrajectory: "Log progress checkpoints to trace long-term trajectory.",
        entriesCount: "{{count}} updates",
        milestonesCount: "{{count}} milestones",
        pulsesCount: "{{count}} sessions",
        selectPeriodHint: "Select any slot to inspect period activity",
      },
      project: {
        milestones: "Milestones",
        noMilestones: "No milestones yet. Add key stages to track long-term completion.",
        recentTimeline: "Project Timeline",
        noEntries: "No progress entries recorded yet.",
        noProjectsTitle: "No tracked projects yet",
        noProjectsDesc: "Sync your Paseo projects or create a project to start tracking progress across weeks and months.",
        noMatchesTitle: "No projects match the current filter",
        stagnantDays: "{{days}}d quiet",
        updatedToday: "Updated today",
        updatedDaysAgo: "{{days}}d ago",
        neverPushed: "No updates yet",
        milestoneRatio: "{{done}}/{{total}} milestones",
        progressModeMilestones: "Auto from milestones",
        progressModeManual: "Manual percentage",
      },
      entryKind: {
        all: "All",
        checkpoint: "Progress",
        milestone: "Milestone",
        phase_change: "Phase",
        blocker: "Blocker",
        decision: "Decision",
      },
      settings: {
        observatorySection: "Long-Horizon Tracking",
        defaultHorizon: "Default time horizon",
        defaultHorizonHint: "Initial time span shown in Overview and Trend charts.",
        stagnantDays: "Quiet reminder threshold (days)",
        stagnantDaysHint: "Highlight active projects without updates for this many days.",
        autoSync: "Auto-sync Paseo projects",
        autoSyncHint: "Automatically import new Paseo projects when opening Moonphase.",
        autoTrack: "Passive daily activity pulses",
        autoTrackHint: "Aggregate completed workspace sessions per day into the rhythm heatmap.",
        showRowBadge: "Workspace row badge",
        showRowBadgeHint: "Show phase and percentage under tracked workspaces in the sidebar.",
        agentTools: "Agent progress tools",
        agentToolsHint: "Allow interactive agents to read and log Moonphase project progress.",
        dataSection: "Data & Review Export",
        storageLocation: "Local store path",
        exportMarkdownAction: "Export Markdown review",
        exportJsonAction: "Export JSON backup",
      },
    },
    "zh-CN": {
      plugin: {
        title: "月相仪",
        panelTitle: "月相进度",
        rowBadgeTitle: "项目月相",
        settingsTitle: "月相仪",
        openOverviewCmd: "打开月相仪",
        openPanelCmd: "打开月相进度面板",
        slashDesc: "为当前项目记录一条长期进展",
        slashHint: "<进展摘要> [NN%] [#里程碑|#阻碍|#决策]",
      },
      nav: {
        overview: "总览",
        timeline: "时间线",
        backToOverview: "返回总览",
      },
      actions: {
        logProgress: "记录进展",
        syncProjects: "同步项目",
        syncing: "同步中…",
        newProject: "新建项目",
        more: "更多操作",
        edit: "编辑项目",
        archive: "归档项目",
        unarchive: "恢复项目",
        delete: "删除",
        cancel: "取消",
        save: "保存",
        saveEntry: "保存记录",
        openWorkspace: "打开工作区",
        openFullView: "全景视图",
        exportMarkdown: "导出 Markdown 复盘",
        exportJson: "导出 JSON 备份",
        importBackup: "导入备份",
        toggleArchived: "显示已归档项目",
        hideArchived: "隐藏已归档项目",
        openSettings: "插件设置",
        trackWorkspace: "将当前项目纳入月相仪",
        addMilestone: "添加里程碑",
        clearFilter: "清空筛选",
      },
      horizon: {
        "30d": "近 30 天",
        "90d": "近 90 天",
        "180d": "近半年",
        all: "全部",
      },
      filter: {
        all: "全部",
        active: "推进中",
        stagnant: "久未推进",
        shipped: "满月交付",
        paused: "休眠",
        searchPlaceholder: "筛选项目名称或摘要…",
      },
      charts: {
        rhythmTitle: "推进节律",
        trajectoryTitle: "进度走势",
        less: "少",
        more: "多",
        noTrajectory: "记录进展后即可查看跨月进度走势。",
        entriesCount: "{{count}} 条记录",
        milestonesCount: "{{count}} 个里程碑",
        pulsesCount: "{{count}} 次会话活跃",
        selectPeriodHint: "点击任意时段查看该期推进详情",
      },
      project: {
        milestones: "里程碑清单",
        noMilestones: "尚未添加里程碑，可拆分关键阶段持续追踪。",
        recentTimeline: "项目时间线",
        noEntries: "暂无进展记录，点击「记录进展」留下第一个里程碑。",
        noProjectsTitle: "还没有追踪中的项目",
        noProjectsDesc: "同步现有 Paseo 项目或手动新建项目，开始跨周、跨月追踪真实进度。",
        noMatchesTitle: "没有符合当前筛选条件的项目",
        stagnantDays: "{{days}} 天未推进",
        updatedToday: "今日推进",
        updatedDaysAgo: "{{days}} 天前",
        neverPushed: "尚无记录",
        milestoneRatio: "{{done}}/{{total}} 里程碑",
        progressModeMilestones: "按里程碑自动计算",
        progressModeManual: "手动标定百分比",
      },
      entryKind: {
        all: "全部",
        checkpoint: "进展",
        milestone: "里程碑",
        phase_change: "月相流转",
        blocker: "阻碍",
        decision: "决策",
      },
      settings: {
        observatorySection: "长期进度追踪",
        defaultHorizon: "默认观察周期",
        defaultHorizonHint: "总览与趋势图初次打开时展示的时间跨度。",
        stagnantDays: "久未推进提醒天数",
        stagnantDaysHint: "活跃项目超过该天数未记录进展时显示温和提示。",
        autoSync: "自动同步 Paseo 项目",
        autoSyncHint: "打开月相仪时自动纳入新出现的 Paseo 项目。",
        autoTrack: "被动记录按日活跃脉冲",
        autoTrackHint: "将已完成的对话与工作区活动按日汇总进推进节律图。",
        showRowBadge: "工作区行显示月相徽标",
        showRowBadgeHint: "在侧栏工作区下方轻提示所属项目的月相与进度。",
        agentTools: "向智能体开放进度读写工具",
        agentToolsHint: "允许交互式智能体读取当前项目长期进度或代为记录阶段进展。",
        dataSection: "数据备份与复盘导出",
        storageLocation: "本地数据路径",
        exportMarkdownAction: "导出 Markdown 复盘",
        exportJsonAction: "导出 JSON 备份",
      },
    },
  },
});

export function isZhLocale(locale: string | undefined): boolean {
  return !locale || locale.toLowerCase().startsWith("zh");
}

export function formatPhaseLabel(phase: MoonPhase, zh: boolean, short = false): string {
  const meta = MOON_PHASE_META[phase];
  if (zh) return short ? meta.zhShort : meta.zhLabel;
  return short ? meta.enShort : meta.enLabel;
}

export function formatEntryKind(kind: MoonEntryKind, zh: boolean): string {
  const mapZh: Record<MoonEntryKind, string> = {
    checkpoint: "进展",
    milestone: "里程碑",
    phase_change: "月相流转",
    blocker: "阻碍",
    decision: "决策",
  };
  const mapEn: Record<MoonEntryKind, string> = {
    checkpoint: "Progress",
    milestone: "Milestone",
    phase_change: "Phase",
    blocker: "Blocker",
    decision: "Decision",
  };
  return (zh ? mapZh : mapEn)[kind];
}

export function formatEntrySource(source: MoonEntrySource, zh: boolean): string | null {
  if (source === "manual") return null;
  const zhMap: Record<Exclude<MoonEntrySource, "manual">, string> = {
    agent: "AI 写入",
    slash: "/moon",
    git: "Git",
    starcode: "Starcode",
    turn: "会话捕获",
    system: "系统",
  };
  const enMap: Record<Exclude<MoonEntrySource, "manual">, string> = {
    agent: "AI",
    slash: "/moon",
    git: "Git",
    starcode: "Starcode",
    turn: "Session",
    system: "System",
  };
  return (zh ? zhMap : enMap)[source];
}

export function formatHorizonLabel(horizon: MoonHorizon, zh: boolean): string {
  const zhMap: Record<MoonHorizon, string> = {
    "30d": "近 30 天",
    "90d": "近 90 天",
    "180d": "近半年",
    all: "全部",
  };
  const enMap: Record<MoonHorizon, string> = {
    "30d": "30D",
    "90d": "90D",
    "180d": "6M",
    all: "All",
  };
  return (zh ? zhMap : enMap)[horizon];
}
