import {
  type PluginScreenProps,
  useTranslation,
  useWorkspaces,
  useWorkspace,
} from "@getpaseo/plugin/client";
import {
  Icon,
  Loading,
  ScrollView,
  TextInput,
  useToast,
} from "@getpaseo/plugin/client/ui";
import { useEffect, useMemo, useState } from "react";
import { Pressable, Text, View } from "react-native";
import type {
  MoonMilestone,
  MoonMilestoneStatus,
  MoonProgressEntry,
  MoonProject,
  MoonProposal,
} from "../shared/contracts";
import {
  HORIZON_DAYS,
  MOON_ENTRY_KINDS,
  MOON_HORIZONS,
  addUtcDays,
  computeActivityHeatmap,
  computeDaysSinceLastProgress,
  computeProjectTrajectory,
  isProjectStagnant,
  normalizePathKey,
  toDateKey,
  type MoonEntryKind,
  type MoonHorizon,
  type MoonPhase,
} from "../shared/moonphase";
import { ActivityRhythmChart, ProgressTrajectoryChart } from "./charts";
import { MOONPHASE_SVG_ICON, PHASE_SVG_ICONS } from "./icons";
import {
  formatEntryKind,
  formatEntrySource,
  formatHorizonLabel,
  formatPhaseLabel,
  isZhLocale,
  moonphaseMessages,
} from "./i18n";
import {
  BackupModal,
  EditEntryModal,
  LogProgressModal,
  OverflowMenuModal,
  ProjectEditorModal,
  type OverflowMenuItem,
} from "./modals";
import { useMoonphaseMutations, useMoonphaseSettingsValues, useMoonphaseState } from "./store";
import { isDarkColor, NO_OUTLINE_WEB, WEB_CURSOR_POINTER, withAlpha } from "./web";

type PrimaryTab = "overview" | "timeline";
type ProjectFilter = "all" | "active" | "stagnant" | "shipped" | "paused";

function phaseAccentColor(phase: MoonPhase, colors: PluginScreenProps["theme"]["colors"]): string {
  if (phase === "full_moon") return colors.statusSuccess;
  if (phase === "waning") return colors.foregroundMuted;
  return colors.accent;
}

function entryKindTone(kind: MoonEntryKind, colors: PluginScreenProps["theme"]["colors"]): string {
  if (kind === "milestone") return colors.statusSuccess;
  if (kind === "blocker") return colors.statusDanger;
  if (kind === "decision") return colors.statusWarning;
  return colors.accent;
}

function monthHeaderLabel(dateKey: string, zh: boolean): string {
  const [y, m] = dateKey.split("-");
  if (!y || !m) return dateKey;
  return zh ? `${y} 年 ${Number(m)} 月` : `${y}-${m}`;
}

function nextMilestoneStatus(status: MoonMilestoneStatus): MoonMilestoneStatus {
  if (status === "planned") return "in_progress";
  if (status === "in_progress") return "done";
  return "planned";
}

function WorkspaceMatchOpener({
  project,
  theme,
  zh,
  navigation,
}: {
  readonly project: MoonProject;
  readonly theme: PluginScreenProps["theme"];
  readonly zh: boolean;
  readonly navigation: PluginScreenProps["navigation"];
}) {
  const normProjectPath = normalizePathKey(project.rootPath);
  const matchedRefs = useWorkspaces({
    where: (ws) =>
      Boolean(
        (project.paseoProjectId && ws.projectId === project.paseoProjectId) ||
          (normProjectPath && normalizePathKey(ws.projectRootPath) === normProjectPath),
      ),
  });
  const matchedWs = useWorkspace(matchedRefs[0] ?? "__moonphase_unmatched__");
  const matchedWorkspaceId = matchedWs?.id ?? null;

  if (!matchedWorkspaceId || !navigation?.openWorkspace) return null;
  const c = theme.colors;
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => navigation.openWorkspace({ workspaceId: matchedWorkspaceId })}
      style={[
        {
          flexDirection: "row",
          alignItems: "center",
          gap: 6,
          paddingHorizontal: 10,
          paddingVertical: 6,
          borderRadius: 4,
          borderWidth: 1,
          borderColor: c.border,
          backgroundColor: c.surface2,
        },
        NO_OUTLINE_WEB,
        WEB_CURSOR_POINTER,
      ]}
    >
      <Icon name="FolderOpen" size={14} color={c.foreground} />
      <Text style={{ color: c.foreground, fontSize: theme.fontSize?.sm ?? 12 }}>
        {zh ? "打开工作区" : "Open workspace"}
      </Text>
    </Pressable>
  );
}

interface ProjectRowProps {
  readonly project: MoonProject;
  readonly milestones: readonly MoonMilestone[];
  readonly latestEntry: MoonProgressEntry | undefined;
  readonly stagnantDays: number;
  readonly nowMs: number;
  readonly theme: PluginScreenProps["theme"];
  readonly compact: boolean;
  readonly zh: boolean;
  readonly onOpenDetail: () => void;
  readonly onQuickLog: () => void;
  readonly onOpenMenu: () => void;
}

function ProjectPhaseRow({
  project,
  milestones,
  latestEntry,
  stagnantDays,
  nowMs,
  theme,
  compact,
  zh,
  onOpenDetail,
  onQuickLog,
  onOpenMenu,
}: ProjectRowProps) {
  const c = theme.colors;
  const dark = isDarkColor(c.surface0);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const showActions = compact || hovered || focused;

  const doneCount = milestones.filter((m) => m.status === "done").length;
  const daysSince = computeDaysSinceLastProgress(project, nowMs);
  const stagnant = isProjectStagnant(project, stagnantDays, nowMs);
  const pColor = phaseAccentColor(project.phase, c);
  const smFont = theme.fontSize?.sm ?? 12;
  const baseFont = theme.fontSize?.base ?? 14;

  const ageLabel =
    project.lastProgressAt === null
      ? zh
        ? "尚无记录"
        : "No updates yet"
      : stagnant
        ? zh
          ? `${daysSince} 天未推进`
          : `${daysSince}d quiet`
        : daysSince === 0
          ? zh
            ? "今日推进"
            : "Today"
          : zh
            ? `${daysSince} 天前`
            : `${daysSince}d ago`;

  return (
    <Pressable
      testID={`project-row-${project.id}`}
      accessibilityRole="button"
      accessibilityLabel={project.name}
      onPress={onOpenDetail}
      onPointerEnter={() => setHovered(true)}
      onPointerLeave={() => setHovered(false)}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      style={[
        {
          backgroundColor: hovered ? c.surface2 : c.surface1,
          borderWidth: 1,
          borderColor: focused ? c.accent : c.border,
          borderRadius: 6,
          paddingHorizontal: compact ? 12 : 16,
          paddingVertical: compact ? 12 : 13,
          gap: 10,
        },
        NO_OUTLINE_WEB,
        WEB_CURSOR_POINTER,
      ]}
    >
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 12,
        }}
      >
        <View
          style={{
            width: 30,
            height: 30,
            borderRadius: 4,
            backgroundColor: withAlpha(pColor, dark ? 0.16 : 0.1),
            alignItems: "center",
            justifyContent: "center",
            flexShrink: 0,
          }}
        >
          <Icon icon={PHASE_SVG_ICONS[project.phase]} size={18} color={pColor} />
        </View>

        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <Text
              numberOfLines={1}
              style={{
                color: c.foreground,
                fontSize: baseFont,
                fontWeight: "600",
                flexShrink: 1,
              }}
            >
              {project.name}
            </Text>
            <View
              style={{
                paddingHorizontal: 6,
                paddingVertical: 1,
                borderRadius: 3,
                backgroundColor: withAlpha(pColor, dark ? 0.18 : 0.11),
              }}
            >
              <Text style={{ color: pColor, fontSize: Math.max(11, smFont - 1), fontWeight: "500" }}>
                {formatPhaseLabel(project.phase, zh)}
              </Text>
            </View>
            {project.archived ? (
              <Text style={{ color: c.foregroundMuted, fontSize: Math.max(11, smFont - 1) }}>
                {zh ? "已归档" : "Archived"}
              </Text>
            ) : null}
          </View>
          <Text
            numberOfLines={1}
            style={{
              color: c.foregroundMuted,
              fontSize: smFont,
            }}
          >
            {latestEntry
              ? `${toDateKey(latestEntry.occurredAt)} · ${latestEntry.title}`
              : project.summary || (zh ? "点击查看项目详情并记录进展" : "Open project to record progress")}
          </Text>
        </View>

        {!compact ? (
          <View style={{ width: 156, gap: 4, flexShrink: 0 }}>
            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
              <Text style={{ color: c.foreground, fontSize: smFont, fontWeight: "600" }}>
                {project.progress}%
              </Text>
              <Text style={{ color: c.foregroundMuted, fontSize: Math.max(11, smFont - 1) }}>
                {milestones.length > 0
                  ? zh
                    ? `${doneCount}/${milestones.length} 里程碑`
                    : `${doneCount}/${milestones.length} ms`
                  : project.targetDate ?? ""}
              </Text>
            </View>
            <View
              style={{
                height: 5,
                borderRadius: 2,
                backgroundColor: c.surface0,
                overflow: "hidden",
              }}
            >
              <View
                style={{
                  width: `${project.progress}%`,
                  height: "100%",
                  backgroundColor: pColor,
                }}
              />
            </View>
          </View>
        ) : null}

        <View
          style={{
            width: compact ? 64 : 84,
            alignItems: "flex-end",
            flexShrink: 0,
          }}
        >
          <Text
            numberOfLines={1}
            style={{
              color: stagnant ? c.statusWarning : c.foregroundMuted,
              fontSize: Math.max(11, smFont - 1),
              fontWeight: stagnant ? "600" : "400",
            }}
          >
            {ageLabel}
          </Text>
        </View>

        {/* Fixed-width Tier 2 action slot: 0px layout shift between resting and hover/focus states */}
        <View
          style={{
            width: compact ? 28 : 60,
            height: 28,
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "flex-end",
            gap: 4,
            flexShrink: 0,
            opacity: showActions ? 1 : 0,
          }}
          pointerEvents={showActions ? "auto" : "none"}
        >
          {!compact ? (
            <Pressable
              testID={`project-quick-log-${project.id}`}
              accessibilityRole="button"
              accessibilityLabel={zh ? `为 ${project.name} 记录进展` : `Log progress for ${project.name}`}
              onPress={(e) => {
                e.stopPropagation?.();
                onQuickLog();
              }}
              style={[
                {
                  width: 26,
                  height: 26,
                  borderRadius: 4,
                  alignItems: "center",
                  justifyContent: "center",
                  backgroundColor: c.surface0,
                  borderWidth: 1,
                  borderColor: c.border,
                },
                NO_OUTLINE_WEB,
                WEB_CURSOR_POINTER,
              ]}
            >
              <Icon name="Plus" size={14} color={c.foreground} />
            </Pressable>
          ) : null}
          <Pressable
            testID={`project-more-${project.id}`}
            accessibilityRole="button"
            accessibilityLabel={zh ? `${project.name} 更多操作` : `More actions for ${project.name}`}
            onPress={(e) => {
              e.stopPropagation?.();
              onOpenMenu();
            }}
            style={[
              {
                width: 26,
                height: 26,
                borderRadius: 4,
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: c.surface0,
                borderWidth: 1,
                borderColor: c.border,
              },
              NO_OUTLINE_WEB,
              WEB_CURSOR_POINTER,
            ]}
          >
            <Icon name="Ellipsis" size={14} color={c.foregroundMuted} />
          </Pressable>
        </View>
      </View>

      {compact ? (
        <View style={{ gap: 4 }}>
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
            <Text style={{ color: c.foreground, fontSize: smFont, fontWeight: "600" }}>
              {project.progress}%
            </Text>
            <Text style={{ color: c.foregroundMuted, fontSize: Math.max(11, smFont - 1) }}>
              {milestones.length > 0
                ? zh
                  ? `${doneCount}/${milestones.length} 里程碑`
                  : `${doneCount}/${milestones.length} milestones`
                : project.targetDate ?? ""}
            </Text>
          </View>
          <View
            style={{
              height: 5,
              borderRadius: 2,
              backgroundColor: c.surface0,
              overflow: "hidden",
            }}
          >
            <View
              style={{
                width: `${project.progress}%`,
                height: "100%",
                backgroundColor: pColor,
              }}
            />
          </View>
        </View>
      ) : null}
    </Pressable>
  );
}

interface TimelineEntryRowProps {
  readonly entry: MoonProgressEntry;
  readonly projectName: string;
  readonly showProjectChip: boolean;
  readonly theme: PluginScreenProps["theme"];
  readonly compact: boolean;
  readonly zh: boolean;
  readonly onSelectProject?: () => void;
  readonly onEdit: () => void;
  readonly onDelete: () => void;
}

function TimelineEntryRow({
  entry,
  projectName,
  showProjectChip,
  theme,
  compact,
  zh,
  onSelectProject,
  onEdit,
  onDelete,
}: TimelineEntryRowProps) {
  const c = theme.colors;
  const dark = isDarkColor(c.surface0);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const showAction = compact || hovered || focused;
  const tone = entryKindTone(entry.kind, c);
  const sourceBadge = formatEntrySource(entry.source, zh);
  const smFont = theme.fontSize?.sm ?? 12;
  const baseFont = theme.fontSize?.base ?? 14;

  return (
    <View
      testID={`timeline-entry-${entry.id}`}
      onPointerEnter={() => setHovered(true)}
      onPointerLeave={() => setHovered(false)}
      style={{
        flexDirection: "row",
        gap: 12,
        paddingVertical: 10,
        paddingHorizontal: 12,
        borderRadius: 6,
        borderWidth: 1,
        borderColor: c.border,
        backgroundColor: hovered ? c.surface2 : c.surface1,
      }}
    >
      <View style={{ width: compact ? 52 : 76, flexShrink: 0, paddingTop: 2 }}>
        <Text style={{ color: c.foregroundMuted, fontSize: Math.max(11, smFont - 1) }}>
          {toDateKey(entry.occurredAt).slice(compact ? 5 : 0)}
        </Text>
      </View>

      <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
          <View
            style={{
              paddingHorizontal: 6,
              paddingVertical: 1,
              borderRadius: 3,
              backgroundColor: withAlpha(tone, dark ? 0.18 : 0.12),
            }}
          >
            <Text style={{ color: tone, fontSize: Math.max(11, smFont - 1), fontWeight: "500" }}>
              {formatEntryKind(entry.kind, zh)}
            </Text>
          </View>
          {sourceBadge ? (
            <View
              style={{
                paddingHorizontal: 5,
                paddingVertical: 1,
                borderRadius: 3,
                borderWidth: 1,
                borderColor: c.border,
                backgroundColor: c.surface0,
              }}
            >
              <Text style={{ color: c.foregroundMuted, fontSize: 10 }}>
                {sourceBadge}
              </Text>
            </View>
          ) : null}
          {showProjectChip && onSelectProject ? (
            <Pressable
              accessibilityRole="button"
              onPress={onSelectProject}
              style={[
                {
                  paddingHorizontal: 6,
                  paddingVertical: 1,
                  borderRadius: 3,
                  borderWidth: 1,
                  borderColor: c.border,
                  backgroundColor: c.surface0,
                },
                NO_OUTLINE_WEB,
                WEB_CURSOR_POINTER,
              ]}
            >
              <Text style={{ color: c.foreground, fontSize: Math.max(11, smFont - 1) }}>
                {projectName}
              </Text>
            </Pressable>
          ) : null}
          {entry.progressAfter !== undefined ? (
            <Text style={{ color: c.foregroundMuted, fontSize: Math.max(11, smFont - 1) }}>
              {entry.progressAfter}%
              {entry.progressDelta
                ? ` (${entry.progressDelta > 0 ? "+" : ""}${entry.progressDelta}%)`
                : ""}
            </Text>
          ) : null}
          {entry.phaseBefore && entry.phaseAfter && entry.phaseBefore !== entry.phaseAfter ? (
            <Text style={{ color: c.foregroundMuted, fontSize: Math.max(11, smFont - 1) }}>
              {formatPhaseLabel(entry.phaseBefore, zh, true)} → {formatPhaseLabel(entry.phaseAfter, zh, true)}
            </Text>
          ) : null}
        </View>

        <Text style={{ color: c.foreground, fontSize: baseFont, fontWeight: "500" }}>
          {entry.title}
        </Text>
        {entry.detail ? (
          <Text style={{ color: c.foregroundMuted, fontSize: smFont, lineHeight: smFont * 1.45 }}>
            {entry.detail}
          </Text>
        ) : null}
      </View>

      <View
        style={{
          width: 58,
          height: 28,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "flex-end",
          gap: 4,
          flexShrink: 0,
          opacity: showAction ? 1 : 0,
        }}
        pointerEvents={showAction ? "auto" : "none"}
      >
        <Pressable
          testID={`edit-entry-${entry.id}`}
          accessibilityRole="button"
          accessibilityLabel={zh ? "修正记录" : "Edit entry"}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onPress={onEdit}
          style={[
            {
              width: 26,
              height: 26,
              borderRadius: 4,
              alignItems: "center",
              justifyContent: "center",
              borderWidth: 1,
              borderColor: c.border,
              backgroundColor: c.surface0,
            },
            NO_OUTLINE_WEB,
            WEB_CURSOR_POINTER,
          ]}
        >
          <Icon name="Pencil" size={12} color={c.foregroundMuted} />
        </Pressable>
        <Pressable
          testID={`delete-entry-${entry.id}`}
          accessibilityRole="button"
          accessibilityLabel={zh ? "删除记录" : "Delete entry"}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onPress={onDelete}
          style={[
            {
              width: 26,
              height: 26,
              borderRadius: 4,
              alignItems: "center",
              justifyContent: "center",
              borderWidth: 1,
              borderColor: c.border,
              backgroundColor: c.surface0,
            },
            NO_OUTLINE_WEB,
            WEB_CURSOR_POINTER,
          ]}
        >
          <Icon name="Trash2" size={13} color={c.foregroundMuted} />
        </Pressable>
      </View>
    </View>
  );
}

function PendingProposalsSection({
  proposals,
  projectNameById,
  theme,
  compact,
  zh,
  busy,
  onAccept,
  onEditAccept,
  onDismiss,
}: {
  readonly proposals: readonly MoonProposal[];
  readonly projectNameById: ReadonlyMap<string, string>;
  readonly theme: PluginScreenProps["theme"];
  readonly compact: boolean;
  readonly zh: boolean;
  readonly busy: boolean;
  readonly onAccept: (proposal: MoonProposal) => void;
  readonly onEditAccept: (proposal: MoonProposal) => void;
  readonly onDismiss: (proposal: MoonProposal) => void;
}) {
  if (proposals.length === 0) return null;
  const c = theme.colors;
  const dark = isDarkColor(c.surface0);
  const smFont = theme.fontSize?.sm ?? 12;
  const baseFont = theme.fontSize?.base ?? 14;

  return (
    <View
      testID="moonphase-proposals-section"
      style={{
        backgroundColor: c.surface1,
        borderWidth: 1,
        borderColor: withAlpha(c.accent, dark ? 0.55 : 0.45),
        borderRadius: 6,
        padding: compact ? 12 : 14,
        gap: 10,
      }}
    >
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
        }}
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: 7 }}>
          <Icon name="CircleDot" size={14} color={c.accent} />
          <Text style={{ color: c.foreground, fontSize: smFont, fontWeight: "600" }}>
            {zh ? `待确认进展（${proposals.length}）` : `Pending updates (${proposals.length})`}
          </Text>
        </View>
        <Text style={{ color: c.foregroundMuted, fontSize: Math.max(11, smFont - 1) }}>
          {zh ? "来自近期 AI 会话自动捕获，可一键采纳或修正" : "Captured from recent sessions"}
        </Text>
      </View>

      <View style={{ gap: 6 }}>
        {proposals.slice(0, 5).map((prop) => {
          const pName = projectNameById.get(prop.projectId) ?? "";
          return (
            <View
              key={prop.id}
              testID={`proposal-row-${prop.id}`}
              style={{
                flexDirection: compact ? "column" : "row",
                alignItems: compact ? "stretch" : "center",
                justifyContent: "space-between",
                gap: 10,
                paddingHorizontal: 10,
                paddingVertical: 8,
                borderRadius: 4,
                borderWidth: 1,
                borderColor: c.border,
                backgroundColor: c.surface0,
              }}
            >
              <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                  {pName ? (
                    <Text style={{ color: c.accent, fontSize: Math.max(11, smFont - 1), fontWeight: "600" }}>
                      {pName}
                    </Text>
                  ) : null}
                  <Text style={{ color: c.foregroundMuted, fontSize: 11 }}>
                    {formatEntryKind(prop.kind, zh)}
                    {prop.suggestedProgress !== undefined ? ` · ${prop.suggestedProgress}%` : ""}
                    {prop.evidence ? ` · ${prop.evidence}` : ""}
                  </Text>
                </View>
                <Text numberOfLines={2} style={{ color: c.foreground, fontSize: baseFont }}>
                  {prop.title}
                </Text>
              </View>

              <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flexShrink: 0 }}>
                <Pressable
                  testID={`proposal-accept-${prop.id}`}
                  accessibilityRole="button"
                  disabled={busy}
                  onPress={() => onAccept(prop)}
                  style={[
                    {
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 4,
                      paddingHorizontal: 10,
                      paddingVertical: 5,
                      borderRadius: 4,
                      backgroundColor: c.accent,
                      opacity: busy ? 0.6 : 1,
                    },
                    NO_OUTLINE_WEB,
                    WEB_CURSOR_POINTER,
                  ]}
                >
                  <Icon name="CircleCheck" size={13} color={c.accentForeground} />
                  <Text style={{ color: c.accentForeground, fontSize: smFont, fontWeight: "600" }}>
                    {zh ? "采纳" : "Accept"}
                  </Text>
                </Pressable>
                <Pressable
                  testID={`proposal-edit-${prop.id}`}
                  accessibilityRole="button"
                  accessibilityLabel={zh ? "修改后采纳" : "Edit before accepting"}
                  disabled={busy}
                  onPress={() => onEditAccept(prop)}
                  style={[
                    {
                      width: 28,
                      height: 28,
                      borderRadius: 4,
                      borderWidth: 1,
                      borderColor: c.border,
                      backgroundColor: c.surface1,
                      alignItems: "center",
                      justifyContent: "center",
                    },
                    NO_OUTLINE_WEB,
                    WEB_CURSOR_POINTER,
                  ]}
                >
                  <Icon name="Pencil" size={13} color={c.foregroundMuted} />
                </Pressable>
                <Pressable
                  testID={`proposal-dismiss-${prop.id}`}
                  accessibilityRole="button"
                  accessibilityLabel={zh ? "忽略提议" : "Dismiss proposal"}
                  disabled={busy}
                  onPress={() => onDismiss(prop)}
                  style={[
                    {
                      width: 28,
                      height: 28,
                      borderRadius: 4,
                      borderWidth: 1,
                      borderColor: c.border,
                      backgroundColor: c.surface1,
                      alignItems: "center",
                      justifyContent: "center",
                    },
                    NO_OUTLINE_WEB,
                    WEB_CURSOR_POINTER,
                  ]}
                >
                  <Icon name="X" size={13} color={c.foregroundMuted} />
                </Pressable>
              </View>
            </View>
          );
        })}
      </View>
    </View>
  );
}

function MilestoneItemRow({
  ms,
  theme,
  compact,
  zh,
  onToggle,
  onDelete,
}: {
  readonly ms: MoonMilestone;
  readonly theme: PluginScreenProps["theme"];
  readonly compact: boolean;
  readonly zh: boolean;
  readonly onToggle: () => void;
  readonly onDelete: () => void;
}) {
  const c = theme.colors;
  const smFont = theme.fontSize?.sm ?? 12;
  const baseFont = theme.fontSize?.base ?? 14;
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const showDelete = compact || hovered || focused;

  const iconName =
    ms.status === "done"
      ? "CircleCheck"
      : ms.status === "in_progress"
        ? "CircleDot"
        : "Circle";
  const iconColor =
    ms.status === "done"
      ? c.statusSuccess
      : ms.status === "in_progress"
        ? c.accent
        : c.foregroundMuted;

  return (
    <View
      testID={`milestone-row-${ms.id}`}
      onPointerEnter={() => setHovered(true)}
      onPointerLeave={() => setHovered(false)}
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 10,
        paddingHorizontal: 10,
        paddingVertical: 8,
        borderRadius: 4,
        borderWidth: 1,
        borderColor: c.border,
        backgroundColor: hovered ? c.surface2 : c.surface0,
      }}
    >
      <Pressable
        testID={`milestone-toggle-${ms.id}`}
        accessibilityRole="button"
        accessibilityLabel={ms.title}
        onPress={onToggle}
        style={[
          {
            flexDirection: "row",
            alignItems: "center",
            gap: 9,
            flex: 1,
            minWidth: 0,
          },
          NO_OUTLINE_WEB,
          WEB_CURSOR_POINTER,
        ]}
      >
        <Icon name={iconName} size={16} color={iconColor} />
        <Text
          style={{
            color: ms.status === "done" ? c.foregroundMuted : c.foreground,
            fontSize: baseFont,
            textDecorationLine: ms.status === "done" ? "line-through" : "none",
            flex: 1,
          }}
        >
          {ms.title}
        </Text>
      </Pressable>
      {ms.targetDate ? (
        <Text style={{ color: c.foregroundMuted, fontSize: Math.max(11, smFont - 1) }}>
          {ms.targetDate}
        </Text>
      ) : null}
      <View
        style={{
          width: 24,
          height: 24,
          alignItems: "center",
          justifyContent: "center",
          opacity: showDelete ? 1 : 0,
        }}
        pointerEvents={showDelete ? "auto" : "none"}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={zh ? "删除里程碑" : "Delete milestone"}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onPress={onDelete}
          style={[
            {
              width: 24,
              height: 24,
              alignItems: "center",
              justifyContent: "center",
              borderRadius: 4,
            },
            NO_OUTLINE_WEB,
            WEB_CURSOR_POINTER,
          ]}
        >
          <Icon name="X" size={13} color={c.foregroundMuted} />
        </Pressable>
      </View>
    </View>
  );
}

export interface MoonphaseScreenExtraProps {
  readonly onOpenSettings?: () => void;
  readonly nowMs?: number;
}

export function MoonphaseScreen({
  theme,
  host,
  layout,
  params,
  navigation,
  onOpenSettings,
  nowMs: fixedNowMs,
}: PluginScreenProps & MoonphaseScreenExtraProps) {
  const { locale } = useTranslation(moonphaseMessages);
  const zh = isZhLocale(locale);
  const toast = useToast();
  const settings = useMoonphaseSettingsValues();
  const stateQuery = useMoonphaseState(host.id, settings.autoSyncProjects);
  const mutations = useMoonphaseMutations(host.id);

  const [tab, setTab] = useState<PrimaryTab>(params.view === "timeline" ? "timeline" : "overview");
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(
    params.projectId?.trim() || null,
  );
  const [horizon, setHorizon] = useState<MoonHorizon>(settings.defaultHorizon);
  const [projectFilter, setProjectFilter] = useState<ProjectFilter>("all");
  const [entryKindFilter, setEntryKindFilter] = useState<MoonEntryKind | "all">("all");
  const [search, setSearch] = useState("");
  const [showArchived, setShowArchived] = useState(false);
  const [trajectoryProjectId, setTrajectoryProjectId] = useState<string | null>(null);

  const [logModalOpen, setLogModalOpen] = useState(false);
  const [logTargetProjectId, setLogTargetProjectId] = useState<string | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingProject, setEditingProject] = useState<MoonProject | null>(null);
  const [backupOpen, setBackupOpen] = useState(false);
  const [headerMenuOpen, setHeaderMenuOpen] = useState(false);
  const [projectMenuTarget, setProjectMenuTarget] = useState<MoonProject | null>(null);
  const [editingEntry, setEditingEntry] = useState<MoonProgressEntry | null>(null);
  const [reviewingProposal, setReviewingProposal] = useState<MoonProposal | null>(null);

  const [newMilestoneTitle, setNewMilestoneTitle] = useState("");
  const [newMilestoneTargetDate, setNewMilestoneTargetDate] = useState("");

  useEffect(() => {
    if (params.projectId?.trim()) {
      setSelectedProjectId(params.projectId.trim());
    }
  }, [params.projectId]);

  useEffect(() => {
    if (params.view === "timeline") {
      setSelectedProjectId(null);
      setTab("timeline");
    }
  }, [params.view]);

  const nowMs = fixedNowMs ?? Date.now();
  const c = theme.colors;
  const dark = isDarkColor(c.surface0);
  const compact = layout.compact;
  const smFont = theme.fontSize?.sm ?? 12;
  const baseFont = theme.fontSize?.base ?? 14;
  const xlFont = theme.fontSize?.xl ?? 20;

  const state = stateQuery.data;
  const projects = state?.projects ?? [];
  const milestones = state?.milestones ?? [];
  const entries = state?.entries ?? [];
  const proposals = state?.proposals ?? [];
  const snapshots = state?.snapshots ?? [];
  const pulses = state?.pulses ?? [];

  const pendingProposals = useMemo(
    () =>
      proposals
        .filter((p) => p.status === "pending")
        .slice()
        .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt)),
    [proposals],
  );

  const selectedProject = useMemo(
    () => (selectedProjectId ? projects.find((p) => p.id === selectedProjectId) ?? null : null),
    [projects, selectedProjectId],
  );

  const sortedProjects = useMemo(() => {
    return projects.slice().sort((a, b) => {
      if (a.archived !== b.archived) return a.archived ? 1 : -1;
      const aTime = a.lastProgressAt ?? a.updatedAt;
      const bTime = b.lastProgressAt ?? b.updatedAt;
      return bTime.localeCompare(aTime);
    });
  }, [projects]);

  const filteredProjects = useMemo(() => {
    const q = search.trim().toLowerCase();
    return sortedProjects.filter((p) => {
      if (!showArchived && p.archived) return false;
      if (projectFilter === "active" && (p.phase === "full_moon" || p.phase === "waning")) {
        return false;
      }
      if (projectFilter === "stagnant" && !isProjectStagnant(p, settings.stagnantDays, nowMs)) {
        return false;
      }
      if (projectFilter === "shipped" && p.phase !== "full_moon") return false;
      if (projectFilter === "paused" && p.phase !== "waning") return false;
      if (q && !`${p.name} ${p.summary}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [sortedProjects, showArchived, projectFilter, search, settings.stagnantDays, nowMs]);

  const activeProjects = useMemo(
    () => sortedProjects.filter((p) => !p.archived),
    [sortedProjects],
  );

  const effectiveTrajectoryProject = useMemo(() => {
    if (selectedProject) return selectedProject;
    if (trajectoryProjectId) {
      const found = activeProjects.find((p) => p.id === trajectoryProjectId);
      if (found) return found;
    }
    return activeProjects[0] ?? null;
  }, [selectedProject, trajectoryProjectId, activeProjects]);

  const heatmap = useMemo(
    () => computeActivityHeatmap(entries, pulses, horizon, nowMs, selectedProject?.id ?? null),
    [entries, pulses, horizon, nowMs, selectedProject?.id],
  );

  const trajectorySeries = useMemo(() => {
    if (!effectiveTrajectoryProject) return null;
    return computeProjectTrajectory(
      effectiveTrajectoryProject,
      snapshots,
      horizon,
      nowMs,
      compact ? 8 : 12,
    );
  }, [effectiveTrajectoryProject, snapshots, horizon, nowMs, compact]);

  const latestEntryByProject = useMemo(() => {
    const map = new Map<string, MoonProgressEntry>();
    for (const e of entries) {
      const cur = map.get(e.projectId);
      if (!cur || e.occurredAt > cur.occurredAt) {
        map.set(e.projectId, e);
      }
    }
    return map;
  }, [entries]);

  const projectNameById = useMemo(
    () => new Map(projects.map((p) => [p.id, p.name])),
    [projects],
  );

  const groupedTimeline = useMemo(() => {
    const horizonDays = HORIZON_DAYS[horizon];
    const cutoffKey = horizonDays !== null ? addUtcDays(toDateKey(nowMs), -horizonDays) : null;
    const filtered = entries
      .filter((e) => {
        if (selectedProject && e.projectId !== selectedProject.id) return false;
        if (entryKindFilter !== "all" && e.kind !== entryKindFilter) return false;
        if (cutoffKey && toDateKey(e.occurredAt) < cutoffKey) return false;
        return true;
      })
      .slice()
      .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt));

    const groups: { monthKey: string; label: string; items: MoonProgressEntry[] }[] = [];
    for (const entry of filtered) {
      const dk = toDateKey(entry.occurredAt);
      const monthKey = dk.slice(0, 7);
      const last = groups[groups.length - 1];
      if (!last || last.monthKey !== monthKey) {
        groups.push({ monthKey, label: monthHeaderLabel(dk, zh), items: [entry] });
      } else {
        last.items.push(entry);
      }
    }
    return groups;
  }, [entries, selectedProject, entryKindFilter, horizon, nowMs, zh]);

  const handleSync = async () => {
    try {
      const res = await mutations.syncProjects.mutateAsync({ includeSignals: true });
      const extra =
        res.gitEntriesAdded > 0 || res.starcodeMilestonesSynced > 0
          ? zh
            ? `，收录 ${res.gitEntriesAdded} 条 Git 进展、${res.starcodeMilestonesSynced} 项 Starcode 里程碑`
            : `, +${res.gitEntriesAdded} Git entries, ${res.starcodeMilestonesSynced} Starcode milestones`
          : "";
      toast.show(
        zh
          ? `已同步：新增 ${res.addedCount} 个项目（共发现 ${res.totalDiscovered} 个）${extra}`
          : `Synced: ${res.addedCount} added (${res.totalDiscovered} found)${extra}`,
        { variant: "success" },
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  };

  const handleSyncSignalsOnly = async (projectId?: string) => {
    try {
      const res = await mutations.syncSignals.mutateAsync({
        ...(projectId ? { projectId } : {}),
        includeGit: true,
        includeStarcode: true,
      });
      toast.show(
        zh
          ? `信号同步完成：${res.gitCommitsIndexed} 次提交，新增 ${res.gitEntriesAdded + res.starcodeEntriesAdded} 条进展，${res.starcodeMilestonesSynced} 项里程碑`
          : `Signals synced: ${res.gitCommitsIndexed} commits, +${res.gitEntriesAdded + res.starcodeEntriesAdded} entries, ${res.starcodeMilestonesSynced} milestones`,
        { variant: "success" },
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  };

  const handleAddMilestone = async () => {
    if (!selectedProject || !newMilestoneTitle.trim()) return;
    const cleanDate = newMilestoneTargetDate.trim();
    if (cleanDate && !/^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) {
      toast.error(zh ? "目标日期请使用 YYYY-MM-DD" : "Use YYYY-MM-DD for target date");
      return;
    }
    try {
      await mutations.upsertMilestone.mutateAsync({
        projectId: selectedProject.id,
        title: newMilestoneTitle.trim(),
        status: "planned",
        ...(cleanDate ? { targetDate: cleanDate } : {}),
      });
      setNewMilestoneTitle("");
      setNewMilestoneTargetDate("");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  };

  const headerOverflowItems: OverflowMenuItem[] = [
    {
      id: "new-project",
      label: zh ? "新建追踪项目" : "New tracked project",
      icon: "FolderPlus",
      onPress: () => {
        setEditingProject(null);
        setEditorOpen(true);
      },
    },
    {
      id: "sync-signals",
      label: zh ? "扫描 Git / Starcode 活动信号" : "Scan Git & Starcode signals",
      icon: "RefreshCw",
      onPress: () => void handleSyncSignalsOnly(),
    },
    {
      id: "backup",
      label: zh ? "导出复盘 / 备份与导入" : "Export review & backup",
      icon: "Download",
      onPress: () => setBackupOpen(true),
    },
    {
      id: "toggle-archived",
      label: showArchived
        ? zh
          ? "隐藏已归档项目"
          : "Hide archived projects"
        : zh
          ? "显示已归档项目"
          : "Show archived projects",
      icon: "Archive",
      onPress: () => setShowArchived((v) => !v),
    },
    ...(onOpenSettings
      ? [
          {
            id: "settings",
            label: zh ? "插件设置" : "Plugin settings",
            icon: "Settings",
            onPress: onOpenSettings,
          },
        ]
      : []),
  ];

  const projectMenuItems: OverflowMenuItem[] = projectMenuTarget
    ? [
        {
          id: "log",
          label: zh ? "记录进展" : "Log progress",
          icon: "Plus",
          onPress: () => {
            setLogTargetProjectId(projectMenuTarget.id);
            setLogModalOpen(true);
          },
        },
        {
          id: "edit",
          label: zh ? "编辑项目信息" : "Edit project",
          icon: "Pencil",
          onPress: () => {
            setEditingProject(projectMenuTarget);
            setEditorOpen(true);
          },
        },
        ...(projectMenuTarget.rootPath
          ? [
              {
                id: "sync-project-signals",
                label: zh ? "同步 Git / Starcode 信号" : "Sync Git & Starcode signals",
                icon: "RefreshCw",
                onPress: () => void handleSyncSignalsOnly(projectMenuTarget.id),
              },
            ]
          : []),
        {
          id: "archive",
          label: projectMenuTarget.archived
            ? zh
              ? "恢复项目"
              : "Restore project"
            : zh
              ? "归档项目"
              : "Archive project",
          icon: "Archive",
          onPress: () => {
            void mutations.upsertProject.mutateAsync({
              id: projectMenuTarget.id,
              name: projectMenuTarget.name,
              archived: !projectMenuTarget.archived,
            });
          },
        },
        {
          id: "delete",
          label: zh ? "删除项目及历史" : "Delete project",
          icon: "Trash2",
          danger: true,
          onPress: () => {
            if (selectedProjectId === projectMenuTarget.id) {
              setSelectedProjectId(null);
            }
            void mutations.deleteProject.mutateAsync({ projectId: projectMenuTarget.id });
          },
        },
      ]
    : [];

  if (stateQuery.isLoading && !state) {
    return (
      <View style={{ flex: 1, backgroundColor: c.surface0 }}>
        <Loading />
      </View>
    );
  }

  const selectedMilestones = selectedProject
    ? milestones
        .filter((m) => m.projectId === selectedProject.id)
        .slice()
        .sort((a, b) => a.order - b.order)
    : [];

  return (
    <View testID="moonphase-screen" style={{ flex: 1, backgroundColor: c.surface0 }}>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{
          paddingHorizontal: compact ? 14 : 28,
          paddingVertical: compact ? 14 : 22,
          gap: compact ? 14 : 18,
          maxWidth: 1240,
          width: "100%",
          alignSelf: "center",
        }}
      >
        {/* Top Bar: Navigation left, Tier 1 actions (primary + secondary) & Tier 3 overflow right */}
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: 12,
            paddingBottom: 12,
            borderBottomWidth: 1,
            borderBottomColor: c.border,
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: 14, flexWrap: "wrap" }}>
            {selectedProject ? (
              <Pressable
                testID="moonphase-back-btn"
                accessibilityRole="button"
                onPress={() => setSelectedProjectId(null)}
                style={[
                  {
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 6,
                    paddingVertical: 4,
                  },
                  NO_OUTLINE_WEB,
                  WEB_CURSOR_POINTER,
                ]}
              >
                <Icon name="ArrowLeft" size={16} color={c.foregroundMuted} />
                <Text style={{ color: c.foregroundMuted, fontSize: baseFont }}>
                  {zh ? "返回总览" : "Overview"}
                </Text>
              </Pressable>
            ) : (
              <>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                  <Icon icon={MOONPHASE_SVG_ICON} size={20} color={c.accent} />
                  <Text
                    style={{
                      color: c.foreground,
                      fontSize: xlFont,
                      fontWeight: "600",
                    }}
                  >
                    {zh ? "月相仪" : "Moonphase"}
                  </Text>
                </View>

                <View
                  style={{
                    flexDirection: "row",
                    borderWidth: 1,
                    borderColor: c.border,
                    borderRadius: 4,
                    backgroundColor: c.surface1,
                    padding: 2,
                    gap: 2,
                  }}
                >
                  {(["overview", "timeline"] as const).map((t) => {
                    const active = tab === t;
                    return (
                      <Pressable
                        key={t}
                        testID={`moonphase-tab-${t}`}
                        accessibilityRole="tab"
                        accessibilityState={{ selected: active }}
                        onPress={() => setTab(t)}
                        style={[
                          {
                            paddingHorizontal: 12,
                            paddingVertical: 5,
                            borderRadius: 3,
                            backgroundColor: active ? c.surface2 : "transparent",
                          },
                          NO_OUTLINE_WEB,
                          WEB_CURSOR_POINTER,
                        ]}
                      >
                        <Text
                          style={{
                            color: active ? c.foreground : c.foregroundMuted,
                            fontSize: smFont,
                            fontWeight: active ? "600" : "400",
                          }}
                        >
                          {t === "overview" ? (zh ? "总览" : "Overview") : zh ? "时间线" : "Timeline"}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </>
            )}
          </View>

          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Pressable
              testID="moonphase-primary-log"
              accessibilityRole="button"
              onPress={() => {
                setLogTargetProjectId(selectedProject?.id ?? activeProjects[0]?.id ?? null);
                setLogModalOpen(true);
              }}
              style={[
                {
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 6,
                  paddingHorizontal: 12,
                  paddingVertical: 7,
                  borderRadius: 4,
                  backgroundColor: c.accent,
                },
                NO_OUTLINE_WEB,
                WEB_CURSOR_POINTER,
              ]}
            >
              <Icon name="Plus" size={14} color={c.accentForeground} />
              <Text style={{ color: c.accentForeground, fontSize: smFont, fontWeight: "600" }}>
                {zh ? "记录进展" : "Log progress"}
              </Text>
            </Pressable>

            {selectedProject ? (
              <Pressable
                testID="moonphase-detail-edit"
                accessibilityRole="button"
                onPress={() => {
                  setEditingProject(selectedProject);
                  setEditorOpen(true);
                }}
                style={[
                  {
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 6,
                    paddingHorizontal: 10,
                    paddingVertical: 7,
                    borderRadius: 4,
                    borderWidth: 1,
                    borderColor: c.border,
                    backgroundColor: c.surface1,
                  },
                  NO_OUTLINE_WEB,
                  WEB_CURSOR_POINTER,
                ]}
              >
                <Icon name="Pencil" size={14} color={c.foreground} />
                <Text style={{ color: c.foreground, fontSize: smFont }}>
                  {zh ? "编辑" : "Edit"}
                </Text>
              </Pressable>
            ) : (
              <Pressable
                testID="moonphase-sync-btn"
                accessibilityRole="button"
                disabled={mutations.syncProjects.isPending}
                onPress={() => void handleSync()}
                style={[
                  {
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 6,
                    paddingHorizontal: 10,
                    paddingVertical: 7,
                    borderRadius: 4,
                    borderWidth: 1,
                    borderColor: c.border,
                    backgroundColor: c.surface1,
                    opacity: mutations.syncProjects.isPending ? 0.6 : 1,
                  },
                  NO_OUTLINE_WEB,
                  WEB_CURSOR_POINTER,
                ]}
              >
                <Icon name="RefreshCw" size={14} color={c.foregroundMuted} />
                {!compact ? (
                  <Text style={{ color: c.foreground, fontSize: smFont }}>
                    {mutations.syncProjects.isPending
                      ? zh
                        ? "同步中…"
                        : "Syncing..."
                      : zh
                        ? "同步项目"
                        : "Sync"}
                  </Text>
                ) : null}
              </Pressable>
            )}

            <Pressable
              testID="moonphase-overflow-btn"
              accessibilityRole="button"
              accessibilityLabel={zh ? "更多操作" : "More actions"}
              onPress={() => {
                if (selectedProject) {
                  setProjectMenuTarget(selectedProject);
                } else {
                  setHeaderMenuOpen(true);
                }
              }}
              style={[
                {
                  width: 32,
                  height: 32,
                  borderRadius: 4,
                  borderWidth: 1,
                  borderColor: c.border,
                  backgroundColor: c.surface1,
                  alignItems: "center",
                  justifyContent: "center",
                },
                NO_OUTLINE_WEB,
                WEB_CURSOR_POINTER,
              ]}
            >
              <Icon name="Ellipsis" size={15} color={c.foregroundMuted} />
            </Pressable>
          </View>
        </View>

        {state?.storageError ? (
          <View
            style={{
              padding: 10,
              borderRadius: 4,
              borderWidth: 1,
              borderColor: c.statusDanger,
              backgroundColor: withAlpha(c.statusDanger, dark ? 0.14 : 0.08),
              flexDirection: "row",
              alignItems: "center",
              gap: 8,
            }}
          >
            <Icon name="CircleAlert" size={15} color={c.statusDanger} />
            <Text style={{ color: c.statusDanger, fontSize: smFont, flex: 1 }}>
              {state.storageError}
            </Text>
          </View>
        ) : null}

        {/* Horizon Bar */}
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: 10,
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
            {MOON_HORIZONS.map((h) => {
              const active = horizon === h;
              return (
                <Pressable
                  key={h}
                  testID={`horizon-${h}`}
                  accessibilityRole="button"
                  onPress={() => setHorizon(h)}
                  style={[
                    {
                      paddingHorizontal: 10,
                      paddingVertical: 5,
                      borderRadius: 4,
                      borderWidth: 1,
                      borderColor: active ? c.accent : c.border,
                      backgroundColor: active
                        ? withAlpha(c.accent, dark ? 0.2 : 0.12)
                        : c.surface1,
                    },
                    NO_OUTLINE_WEB,
                    WEB_CURSOR_POINTER,
                  ]}
                >
                  <Text
                    style={{
                      color: active ? c.foreground : c.foregroundMuted,
                      fontSize: smFont,
                      fontWeight: active ? "600" : "400",
                    }}
                  >
                    {formatHorizonLabel(h, zh)}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {!selectedProject && tab === "overview" ? (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <TextInput
                testID="moonphase-search-input"
                value={search}
                onChangeText={setSearch}
                placeholder={zh ? "筛选项目…" : "Filter projects..."}
                placeholderTextColor={c.foregroundMuted}
                style={[
                  {
                    width: compact ? 150 : 200,
                    paddingHorizontal: 10,
                    paddingVertical: 5,
                    borderRadius: 4,
                    borderWidth: 1,
                    borderColor: c.border,
                    backgroundColor: c.surface1,
                    color: c.foreground,
                    fontSize: smFont,
                  },
                  NO_OUTLINE_WEB,
                ]}
              />
            </View>
          ) : null}
        </View>

        {/* PROJECT DETAIL VIEW */}
        {selectedProject ? (
          <View testID="moonphase-project-detail" style={{ gap: 18 }}>
            <View
              style={{
                backgroundColor: c.surface1,
                borderWidth: 1,
                borderColor: c.border,
                borderRadius: 6,
                padding: compact ? 14 : 18,
                gap: 12,
              }}
            >
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "space-between",
                  flexWrap: "wrap",
                  gap: 12,
                }}
              >
                <View style={{ flexDirection: "row", alignItems: "center", gap: 12, flex: 1, minWidth: 200 }}>
                  <View
                    style={{
                      width: 38,
                      height: 38,
                      borderRadius: 5,
                      backgroundColor: withAlpha(phaseAccentColor(selectedProject.phase, c), dark ? 0.18 : 0.1),
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <Icon
                      icon={PHASE_SVG_ICONS[selectedProject.phase]}
                      size={22}
                      color={phaseAccentColor(selectedProject.phase, c)}
                    />
                  </View>
                  <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                    <Text style={{ color: c.foreground, fontSize: xlFont, fontWeight: "600" }}>
                      {selectedProject.name}
                    </Text>
                    <Text style={{ color: c.foregroundMuted, fontSize: smFont }}>
                      {formatPhaseLabel(selectedProject.phase, zh)} · {selectedProject.progress}%
                      {selectedProject.targetDate
                        ? ` · ${zh ? "目标" : "Target"} ${selectedProject.targetDate}`
                        : ""}
                    </Text>
                  </View>
                </View>

                <WorkspaceMatchOpener
                  project={selectedProject}
                  theme={theme}
                  zh={zh}
                  navigation={navigation}
                />
              </View>

              {selectedProject.summary ? (
                <Text style={{ color: c.foreground, fontSize: baseFont, lineHeight: baseFont * 1.5 }}>
                  {selectedProject.summary}
                </Text>
              ) : null}

              <View
                style={{
                  height: 7,
                  borderRadius: 3,
                  backgroundColor: c.surface0,
                  overflow: "hidden",
                }}
              >
                <View
                  style={{
                    width: `${selectedProject.progress}%`,
                    height: "100%",
                    backgroundColor: phaseAccentColor(selectedProject.phase, c),
                  }}
                />
              </View>
            </View>

            <View
              style={{
                flexDirection: compact ? "column" : "row",
                alignItems: "stretch",
                gap: 14,
              }}
            >
              <View style={{ flex: 7 }}>
                <ProgressTrajectoryChart
                  series={trajectorySeries}
                  theme={theme}
                  zh={zh}
                  compact={compact}
                  title={zh ? "项目进度走势" : "Project Trajectory"}
                />
              </View>
              <View style={{ flex: 5 }}>
                <ActivityRhythmChart
                  heatmap={heatmap}
                  theme={theme}
                  zh={zh}
                  compact={compact}
                  title={zh ? "推进节律" : "Activity Rhythm"}
                />
              </View>
            </View>

            <PendingProposalsSection
              proposals={pendingProposals.filter((p) => p.projectId === selectedProject.id)}
              projectNameById={projectNameById}
              theme={theme}
              compact={compact}
              zh={zh}
              busy={mutations.reviewProposal.isPending}
              onAccept={(prop) => {
                void mutations.reviewProposal.mutateAsync({ proposalId: prop.id, action: "accept" });
              }}
              onEditAccept={(prop) => {
                setEditingEntry(null);
                setReviewingProposal(prop);
              }}
              onDismiss={(prop) => {
                void mutations.reviewProposal.mutateAsync({ proposalId: prop.id, action: "dismiss" });
              }}
            />

            {/* Milestones */}
            <View
              testID="moonphase-milestones-section"
              style={{
                backgroundColor: c.surface1,
                borderWidth: 1,
                borderColor: c.border,
                borderRadius: 6,
                padding: compact ? 12 : 16,
                gap: 12,
              }}
            >
              <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                <Text style={{ color: c.foreground, fontSize: baseFont, fontWeight: "600" }}>
                  {zh ? "里程碑清单" : "Milestones"}
                </Text>
                <Text style={{ color: c.foregroundMuted, fontSize: smFont }}>
                  {selectedMilestones.filter((m) => m.status === "done").length}/{selectedMilestones.length}
                </Text>
              </View>

              {selectedMilestones.length === 0 ? (
                <Text style={{ color: c.foregroundMuted, fontSize: smFont }}>
                  {zh ? "尚未添加里程碑，可拆分关键阶段持续追踪。" : "No milestones yet."}
                </Text>
              ) : (
                <View style={{ gap: 6 }}>
                  {selectedMilestones.map((ms) => (
                    <MilestoneItemRow
                      key={ms.id}
                      ms={ms}
                      theme={theme}
                      compact={compact}
                      zh={zh}
                      onToggle={() =>
                        void mutations.upsertMilestone.mutateAsync({
                          id: ms.id,
                          projectId: selectedProject.id,
                          title: ms.title,
                          status: nextMilestoneStatus(ms.status),
                        })
                      }
                      onDelete={() =>
                        void mutations.deleteMilestone.mutateAsync({ milestoneId: ms.id })
                      }
                    />
                  ))}
                </View>
              )}

              <View style={{ flexDirection: compact ? "column" : "row", gap: 8 }}>
                <TextInput
                  testID="milestone-add-input"
                  value={newMilestoneTitle}
                  onChangeText={setNewMilestoneTitle}
                  placeholder={zh ? "输入新里程碑名称…" : "New milestone title..."}
                  placeholderTextColor={c.foregroundMuted}
                  style={[
                    {
                      flex: 1,
                      borderWidth: 1,
                      borderColor: c.border,
                      borderRadius: 4,
                      backgroundColor: c.surface0,
                      color: c.foreground,
                      fontSize: smFont,
                      paddingHorizontal: 10,
                      paddingVertical: 7,
                    },
                    NO_OUTLINE_WEB,
                  ]}
                />
                <View style={{ flexDirection: "row", gap: 8 }}>
                  <TextInput
                    value={newMilestoneTargetDate}
                    onChangeText={setNewMilestoneTargetDate}
                    placeholder="YYYY-MM-DD"
                    placeholderTextColor={c.foregroundMuted}
                    style={[
                      {
                        width: 118,
                        borderWidth: 1,
                        borderColor: c.border,
                        borderRadius: 4,
                        backgroundColor: c.surface0,
                        color: c.foreground,
                        fontSize: smFont,
                        paddingHorizontal: 9,
                        paddingVertical: 7,
                      },
                      NO_OUTLINE_WEB,
                    ]}
                  />
                  <Pressable
                    testID="milestone-add-submit"
                    accessibilityRole="button"
                    onPress={() => void handleAddMilestone()}
                    style={[
                      {
                        paddingHorizontal: 12,
                        paddingVertical: 7,
                        borderRadius: 4,
                        borderWidth: 1,
                        borderColor: c.border,
                        backgroundColor: c.surface2,
                        alignItems: "center",
                        justifyContent: "center",
                      },
                      NO_OUTLINE_WEB,
                      WEB_CURSOR_POINTER,
                    ]}
                  >
                    <Text style={{ color: c.foreground, fontSize: smFont, fontWeight: "500" }}>
                      {zh ? "添加" : "Add"}
                    </Text>
                  </Pressable>
                </View>
              </View>
            </View>

            {/* Project Timeline */}
            <View style={{ gap: 10 }}>
              <Text style={{ color: c.foreground, fontSize: baseFont, fontWeight: "600" }}>
                {zh ? "项目时间线" : "Project Timeline"}
              </Text>
              {groupedTimeline.length === 0 ? (
                <View
                  style={{
                    padding: 20,
                    borderRadius: 6,
                    borderWidth: 1,
                    borderColor: c.border,
                    backgroundColor: c.surface1,
                    alignItems: "center",
                  }}
                >
                  <Text style={{ color: c.foregroundMuted, fontSize: smFont }}>
                    {zh ? "该周期内暂无进展记录。" : "No progress entries in this time span."}
                  </Text>
                </View>
              ) : (
                groupedTimeline.map((group) => (
                  <View key={group.monthKey} style={{ gap: 8 }}>
                    <Text style={{ color: c.foregroundMuted, fontSize: smFont, fontWeight: "600" }}>
                      {group.label}
                    </Text>
                    {group.items.map((entry) => (
                      <TimelineEntryRow
                        key={entry.id}
                        entry={entry}
                        projectName={selectedProject.name}
                        showProjectChip={false}
                        theme={theme}
                        compact={compact}
                        zh={zh}
                        onEdit={() => {
                          setReviewingProposal(null);
                          setEditingEntry(entry);
                        }}
                        onDelete={() => void mutations.deleteEntry.mutateAsync({ entryId: entry.id })}
                      />
                    ))}
                  </View>
                ))
              )}
            </View>
          </View>
        ) : tab === "overview" ? (
          /* OVERVIEW TAB */
          <View testID="moonphase-overview" style={{ gap: 18 }}>
            {activeProjects.length > 0 ? (
              <View style={{ flexDirection: compact ? "column" : "row", alignItems: "stretch", gap: 14 }}>
                <View style={{ flex: 5 }}>
                  <ActivityRhythmChart
                    heatmap={heatmap}
                    theme={theme}
                    zh={zh}
                    compact={compact}
                    title={zh ? "跨项目推进节律" : "Progress Rhythm"}
                  />
                </View>
                <View style={{ flex: 7 }}>
                  <ProgressTrajectoryChart
                    series={trajectorySeries}
                    candidates={activeProjects.map((p) => ({
                      id: p.id,
                      name: p.name,
                      progress: p.progress,
                    }))}
                    selectedProjectId={effectiveTrajectoryProject?.id ?? null}
                    onSelectProject={(id) => setTrajectoryProjectId(id)}
                    theme={theme}
                    zh={zh}
                    compact={compact}
                    title={zh ? "长期进度走势" : "Progress Trajectory"}
                  />
                </View>
              </View>
            ) : null}

            <PendingProposalsSection
              proposals={pendingProposals}
              projectNameById={projectNameById}
              theme={theme}
              compact={compact}
              zh={zh}
              busy={mutations.reviewProposal.isPending}
              onAccept={(prop) => {
                void mutations.reviewProposal.mutateAsync({ proposalId: prop.id, action: "accept" });
              }}
              onEditAccept={(prop) => {
                setEditingEntry(null);
                setReviewingProposal(prop);
              }}
              onDismiss={(prop) => {
                void mutations.reviewProposal.mutateAsync({ proposalId: prop.id, action: "dismiss" });
              }}
            />

            {/* Project Filter Bar */}
            {projects.length > 0 ? (
              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                  {(
                    [
                      ["all", zh ? "全部" : "All"],
                      ["active", zh ? "推进中" : "Active"],
                      ["stagnant", zh ? "久未推进" : "Quiet"],
                      ["shipped", zh ? "满月交付" : "Shipped"],
                      ["paused", zh ? "休眠" : "Paused"],
                    ] as const
                  ).map(([key, label]) => {
                    const active = projectFilter === key;
                    return (
                      <Pressable
                        key={key}
                        testID={`filter-${key}`}
                        accessibilityRole="button"
                        onPress={() => setProjectFilter(key)}
                        style={[
                          {
                            paddingHorizontal: 9,
                            paddingVertical: 4,
                            borderRadius: 4,
                            borderWidth: 1,
                            borderColor: active ? c.accent : c.border,
                            backgroundColor: active
                              ? withAlpha(c.accent, dark ? 0.18 : 0.11)
                              : "transparent",
                          },
                          NO_OUTLINE_WEB,
                          WEB_CURSOR_POINTER,
                        ]}
                      >
                        <Text
                          style={{
                            color: active ? c.foreground : c.foregroundMuted,
                            fontSize: smFont,
                          }}
                        >
                          {label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
                <Text style={{ color: c.foregroundMuted, fontSize: smFont }}>
                  {zh ? `${filteredProjects.length} 个项目` : `${filteredProjects.length} projects`}
                </Text>
              </View>
            ) : null}

            {/* Project List or Honest Empty State */}
            {projects.length === 0 ? (
              <View
                testID="moonphase-empty-state"
                style={{
                  backgroundColor: c.surface1,
                  borderWidth: 1,
                  borderColor: c.border,
                  borderRadius: 6,
                  padding: compact ? 22 : 36,
                  alignItems: "center",
                  gap: 12,
                }}
              >
                <Icon icon={MOONPHASE_SVG_ICON} size={32} color={c.accent} />
                <Text style={{ color: c.foreground, fontSize: baseFont + 2, fontWeight: "600" }}>
                  {zh ? "还没有追踪中的项目" : "No tracked projects yet"}
                </Text>
                <Text
                  style={{
                    color: c.foregroundMuted,
                    fontSize: smFont,
                    textAlign: "center",
                    maxWidth: 480,
                    lineHeight: smFont * 1.5,
                  }}
                >
                  {zh
                    ? "同步现有 Paseo 项目或手动新建项目，开始跨周、跨月记录里程碑与长期走势。"
                    : "Sync your Paseo projects or create a project to start tracking milestones and long-term progress."}
                </Text>
                <View style={{ flexDirection: "row", gap: 10, paddingTop: 4, width: compact ? "100%" : 320 }}>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => void handleSync()}
                    style={[
                      {
                        flex: 1,
                        flexDirection: "row",
                        alignItems: "center",
                        justifyContent: "center",
                        gap: 6,
                        paddingHorizontal: 14,
                        paddingVertical: 8,
                        borderRadius: 4,
                        backgroundColor: c.accent,
                      },
                      NO_OUTLINE_WEB,
                      WEB_CURSOR_POINTER,
                    ]}
                  >
                    <Icon name="RefreshCw" size={14} color={c.accentForeground} />
                    <Text style={{ color: c.accentForeground, fontSize: smFont, fontWeight: "600" }}>
                      {zh ? "同步 Paseo 项目" : "Sync Paseo projects"}
                    </Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => {
                      setEditingProject(null);
                      setEditorOpen(true);
                    }}
                    style={[
                      {
                        flex: 1,
                        flexDirection: "row",
                        alignItems: "center",
                        justifyContent: "center",
                        gap: 6,
                        paddingHorizontal: 14,
                        paddingVertical: 8,
                        borderRadius: 4,
                        borderWidth: 1,
                        borderColor: c.border,
                        backgroundColor: c.surface2,
                      },
                      NO_OUTLINE_WEB,
                      WEB_CURSOR_POINTER,
                    ]}
                  >
                    <Icon name="FolderPlus" size={14} color={c.foreground} />
                    <Text style={{ color: c.foreground, fontSize: smFont }}>
                      {zh ? "新建项目" : "New project"}
                    </Text>
                  </Pressable>
                </View>
              </View>
            ) : filteredProjects.length === 0 ? (
              <View
                style={{
                  backgroundColor: c.surface1,
                  borderWidth: 1,
                  borderColor: c.border,
                  borderRadius: 6,
                  padding: 24,
                  alignItems: "center",
                  gap: 10,
                }}
              >
                <Text style={{ color: c.foregroundMuted, fontSize: smFont }}>
                  {zh ? "没有符合当前筛选条件的项目。" : "No projects match the current filter."}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    setProjectFilter("all");
                    setSearch("");
                  }}
                  style={[
                    {
                      paddingHorizontal: 12,
                      paddingVertical: 6,
                      borderRadius: 4,
                      borderWidth: 1,
                      borderColor: c.border,
                      backgroundColor: c.surface2,
                    },
                    NO_OUTLINE_WEB,
                    WEB_CURSOR_POINTER,
                  ]}
                >
                  <Text style={{ color: c.foreground, fontSize: smFont }}>
                    {zh ? "清空筛选" : "Clear filter"}
                  </Text>
                </Pressable>
              </View>
            ) : (
              <View style={{ gap: 8 }}>
                {filteredProjects.map((project) => (
                  <ProjectPhaseRow
                    key={project.id}
                    project={project}
                    milestones={milestones.filter((m) => m.projectId === project.id)}
                    latestEntry={latestEntryByProject.get(project.id)}
                    stagnantDays={settings.stagnantDays}
                    nowMs={nowMs}
                    theme={theme}
                    compact={compact}
                    zh={zh}
                    onOpenDetail={() => setSelectedProjectId(project.id)}
                    onQuickLog={() => {
                      setLogTargetProjectId(project.id);
                      setLogModalOpen(true);
                    }}
                    onOpenMenu={() => setProjectMenuTarget(project)}
                  />
                ))}
              </View>
            )}
          </View>
        ) : (
          /* TIMELINE TAB */
          <View testID="moonphase-timeline" style={{ gap: 14 }}>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
              {(["all", ...MOON_ENTRY_KINDS] as const).map((k) => {
                const active = entryKindFilter === k;
                return (
                  <Pressable
                    key={k}
                    testID={`timeline-filter-${k}`}
                    accessibilityRole="button"
                    onPress={() => setEntryKindFilter(k)}
                    style={[
                      {
                        paddingHorizontal: 9,
                        paddingVertical: 4,
                        borderRadius: 4,
                        borderWidth: 1,
                        borderColor: active ? c.accent : c.border,
                        backgroundColor: active
                          ? withAlpha(c.accent, dark ? 0.18 : 0.11)
                          : "transparent",
                      },
                      NO_OUTLINE_WEB,
                      WEB_CURSOR_POINTER,
                    ]}
                  >
                    <Text
                      style={{
                        color: active ? c.foreground : c.foregroundMuted,
                        fontSize: smFont,
                      }}
                    >
                      {k === "all" ? (zh ? "全部类型" : "All") : formatEntryKind(k, zh)}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {groupedTimeline.length === 0 ? (
              <View
                style={{
                  padding: 28,
                  borderRadius: 6,
                  borderWidth: 1,
                  borderColor: c.border,
                  backgroundColor: c.surface1,
                  alignItems: "center",
                  gap: 8,
                }}
              >
                <Text style={{ color: c.foregroundMuted, fontSize: smFont }}>
                  {zh ? "所选时间范围内暂无进度记录。" : "No progress entries in this time span."}
                </Text>
              </View>
            ) : (
              groupedTimeline.map((group) => (
                <View key={group.monthKey} style={{ gap: 8 }}>
                  <View
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      justifyContent: "space-between",
                      paddingTop: 4,
                    }}
                  >
                    <Text style={{ color: c.foreground, fontSize: smFont, fontWeight: "600" }}>
                      {group.label}
                    </Text>
                    <Text style={{ color: c.foregroundMuted, fontSize: Math.max(11, smFont - 1) }}>
                      {zh ? `${group.items.length} 条` : `${group.items.length}`}
                    </Text>
                  </View>
                  {group.items.map((entry) => (
                    <TimelineEntryRow
                      key={entry.id}
                      entry={entry}
                      projectName={projectNameById.get(entry.projectId) ?? (zh ? "未命名项目" : "Project")}
                      showProjectChip
                      theme={theme}
                      compact={compact}
                      zh={zh}
                      onSelectProject={() => setSelectedProjectId(entry.projectId)}
                      onEdit={() => {
                        setReviewingProposal(null);
                        setEditingEntry(entry);
                      }}
                      onDelete={() => void mutations.deleteEntry.mutateAsync({ entryId: entry.id })}
                    />
                  ))}
                </View>
              ))
            )}
          </View>
        )}
      </ScrollView>

      {/* Modals */}
      <LogProgressModal
        open={logModalOpen}
        onOpenChange={setLogModalOpen}
        projects={projects}
        defaultProjectId={logTargetProjectId}
        theme={theme}
        zh={zh}
        saving={mutations.logProgress.isPending}
        onSubmit={async (payload) => {
          await mutations.logProgress.mutateAsync({ ...payload, source: "manual" });
          toast.show(zh ? "已记录进展" : "Progress logged", { variant: "success" });
        }}
      />

      <ProjectEditorModal
        open={editorOpen}
        onOpenChange={setEditorOpen}
        project={editingProject}
        theme={theme}
        zh={zh}
        saving={mutations.upsertProject.isPending}
        onSubmit={async (payload) => {
          const res = await mutations.upsertProject.mutateAsync(payload);
          if (!editingProject) {
            setSelectedProjectId(res.project.id);
          }
          toast.show(
            editingProject
              ? zh
                ? "已更新项目"
                : "Project updated"
              : zh
                ? "已创建项目"
                : "Project created",
            { variant: "success" },
          );
        }}
      />

      <BackupModal
        open={backupOpen}
        onOpenChange={setBackupOpen}
        horizon={horizon}
        theme={theme}
        zh={zh}
        onExport={(h) => mutations.exportBackup.mutateAsync({ horizon: h })}
        onImport={(json, mode) => mutations.importBackup.mutateAsync({ json, mode })}
      />

      <EditEntryModal
        open={editingEntry !== null || reviewingProposal !== null}
        onOpenChange={(next) => {
          if (!next) {
            setEditingEntry(null);
            setReviewingProposal(null);
          }
        }}
        entry={editingEntry}
        proposal={reviewingProposal}
        theme={theme}
        zh={zh}
        saving={mutations.updateEntry.isPending || mutations.reviewProposal.isPending}
        onSaveEntry={async (payload) => {
          await mutations.updateEntry.mutateAsync(payload);
          toast.show(zh ? "已修正记录" : "Entry updated", { variant: "success" });
        }}
        onAcceptProposal={async (payload) => {
          await mutations.reviewProposal.mutateAsync({
            proposalId: payload.proposalId,
            action: "accept",
            title: payload.title,
            detail: payload.detail,
            kind: payload.kind,
            progressAfter: payload.progressAfter,
          });
          toast.show(zh ? "已采纳并写入时间线" : "Proposal accepted", { variant: "success" });
        }}
      />

      <OverflowMenuModal
        open={headerMenuOpen}
        onOpenChange={setHeaderMenuOpen}
        title={zh ? "月相仪操作" : "Moonphase Actions"}
        items={headerOverflowItems}
        theme={theme}
      />

      <OverflowMenuModal
        open={projectMenuTarget !== null}
        onOpenChange={(next) => {
          if (!next) setProjectMenuTarget(null);
        }}
        title={projectMenuTarget?.name ?? ""}
        items={projectMenuItems}
        theme={theme}
      />
    </View>
  );
}
