import {
  type PluginWorkspacePanelProps,
  useTranslation,
  useWorkspace,
} from "@getpaseo/plugin/client";
import { Icon, Loading, ScrollView, TextInput, useToast } from "@getpaseo/plugin/client/ui";
import { useEffect, useMemo, useState } from "react";
import { Pressable, Text, View } from "react-native";
import {
  clampProgress,
  computeDaysSinceLastProgress,
  normalizePathKey,
  toDateKey,
  type MoonMilestoneStatus,
} from "../shared/moonphase";
import { MOONPHASE_SVG_ICON, PHASE_SVG_ICONS } from "./icons";
import { formatEntrySource, formatPhaseLabel, isZhLocale, moonphaseMessages } from "./i18n";
import { useMoonphaseMutations, useMoonphaseState } from "./store";
import { isDarkColor, NO_OUTLINE_WEB, WEB_CURSOR_POINTER, withAlpha } from "./web";

function nextStatus(status: MoonMilestoneStatus): MoonMilestoneStatus {
  if (status === "planned") return "in_progress";
  if (status === "in_progress") return "done";
  return "planned";
}

export function MoonphaseWorkspacePanel({
  theme,
  host,
  layout,
  workspaceId,
  tab,
  openScreen,
}: PluginWorkspacePanelProps) {
  const { locale } = useTranslation(moonphaseMessages);
  const zh = isZhLocale(locale);
  const toast = useToast();
  const workspace = useWorkspace(workspaceId);
  const stateQuery = useMoonphaseState(host.id, false);
  const mutations = useMoonphaseMutations(host.id);

  const [quickTitle, setQuickTitle] = useState("");
  const [quickProgress, setQuickProgress] = useState("");

  const c = theme.colors;
  const dark = isDarkColor(c.surface0);
  const smFont = theme.fontSize?.sm ?? 12;
  const baseFont = theme.fontSize?.base ?? 14;

  const state = stateQuery.data;
  const matchedProject = useMemo(() => {
    if (!state || !workspace) return null;
    const byId = state.projects.find((p) => p.paseoProjectId === workspace.projectId);
    if (byId) return byId;
    const norm = normalizePathKey(workspace.projectRootPath || workspace.directory);
    if (!norm) return null;
    return (
      state.projects.find((p) => normalizePathKey(p.rootPath) === norm) ??
      state.projects.find((p) => {
        const key = normalizePathKey(p.rootPath);
        return Boolean(key && norm.startsWith(`${key}/`));
      }) ??
      null
    );
  }, [state, workspace]);

  const { setTitle } = tab;
  useEffect(() => {
    if (matchedProject) {
      setTitle(`${zh ? "月相" : "Phase"} · ${matchedProject.progress}%`);
    } else {
      setTitle(null);
    }
  }, [matchedProject?.progress, matchedProject?.id, setTitle, zh]);

  if (stateQuery.isLoading && !state) {
    return (
      <View style={{ flex: 1, backgroundColor: c.surface0 }}>
        <Loading />
      </View>
    );
  }

  const projectMilestones = matchedProject
    ? (state?.milestones ?? [])
        .filter((m) => m.projectId === matchedProject.id)
        .slice()
        .sort((a, b) => a.order - b.order)
    : [];
  const projectEntries = matchedProject
    ? (state?.entries ?? [])
        .filter((e) => e.projectId === matchedProject.id)
        .slice()
        .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt))
        .slice(0, 6)
    : [];
  const projectProposals = matchedProject
    ? (state?.proposals ?? [])
        .filter((p) => p.projectId === matchedProject.id && p.status === "pending")
        .slice()
        .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt))
        .slice(0, 3)
    : [];

  const handleTrackCurrent = async () => {
    if (!workspace) return;
    try {
      await mutations.upsertProject.mutateAsync({
        name: workspace.projectDisplayName || workspace.name,
        paseoProjectId: workspace.projectId,
        rootPath: workspace.projectRootPath || workspace.directory,
        phase: "new_moon",
        progress: 0,
      });
      toast.show(zh ? "已纳入月相仪追踪" : "Project added to Moonphase", { variant: "success" });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  };

  const handleQuickLog = async () => {
    if (!matchedProject || !quickTitle.trim()) return;
    let progressAfter: number | undefined;
    if (quickProgress.trim() !== "") {
      const parsed = Number(quickProgress.trim());
      if (!Number.isFinite(parsed) || parsed < 0 || parsed > 100) {
        toast.error(zh ? "进度请输入 0–100" : "Progress must be 0–100");
        return;
      }
      progressAfter = clampProgress(parsed);
    }
    try {
      await mutations.logProgress.mutateAsync({
        projectId: matchedProject.id,
        title: quickTitle.trim(),
        ...(progressAfter !== undefined ? { progressAfter } : {}),
        workspaceId,
        source: "manual",
      });
      setQuickTitle("");
      setQuickProgress("");
      toast.show(zh ? "已记录进展" : "Progress logged", { variant: "success" });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <View testID="moonphase-workspace-panel" style={{ flex: 1, backgroundColor: c.surface0 }}>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{
          padding: layout.compact ? 12 : 16,
          gap: 14,
        }}
      >
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 7, flex: 1, minWidth: 0 }}>
            <Icon icon={MOONPHASE_SVG_ICON} size={17} color={c.accent} />
            <Text
              numberOfLines={1}
              style={{ color: c.foreground, fontSize: baseFont, fontWeight: "600", flex: 1 }}
            >
              {matchedProject?.name ?? workspace?.projectDisplayName ?? (zh ? "月相进度" : "Moonphase")}
            </Text>
          </View>

          {typeof openScreen === "function" ? (
            <Pressable
              testID="workspace-panel-open-full"
              accessibilityRole="button"
              onPress={() =>
                openScreen({
                  screenId: "moonphase",
                  ...(matchedProject ? { params: { projectId: matchedProject.id } } : {}),
                })
              }
              style={[
                {
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 5,
                  paddingHorizontal: 8,
                  paddingVertical: 4,
                  borderRadius: 4,
                  borderWidth: 1,
                  borderColor: c.border,
                  backgroundColor: c.surface1,
                },
                NO_OUTLINE_WEB,
                WEB_CURSOR_POINTER,
              ]}
            >
              <Icon name="Maximize2" size={12} color={c.foregroundMuted} />
              <Text style={{ color: c.foreground, fontSize: Math.max(11, smFont - 1) }}>
                {zh ? "全景" : "Observatory"}
              </Text>
            </Pressable>
          ) : null}
        </View>

        {!matchedProject ? (
          <View
            style={{
              backgroundColor: c.surface1,
              borderWidth: 1,
              borderColor: c.border,
              borderRadius: 6,
              padding: 16,
              gap: 10,
            }}
          >
            <Text style={{ color: c.foregroundMuted, fontSize: smFont, lineHeight: smFont * 1.5 }}>
              {zh
                ? "当前工作区所属项目尚未纳入月相仪长期追踪。"
                : "This workspace's project is not tracked in Moonphase yet."}
            </Text>
            <Pressable
              testID="workspace-panel-track-btn"
              accessibilityRole="button"
              onPress={() => void handleTrackCurrent()}
              style={[
                {
                  paddingVertical: 8,
                  borderRadius: 4,
                  backgroundColor: c.accent,
                  alignItems: "center",
                },
                NO_OUTLINE_WEB,
                WEB_CURSOR_POINTER,
              ]}
            >
              <Text style={{ color: c.accentForeground, fontSize: smFont, fontWeight: "600" }}>
                {zh ? "纳入月相仪追踪" : "Track this project"}
              </Text>
            </Pressable>
          </View>
        ) : (
          <>
            {/* Phase & Progress Card */}
            <View
              style={{
                backgroundColor: c.surface1,
                borderWidth: 1,
                borderColor: c.border,
                borderRadius: 6,
                padding: 12,
                gap: 8,
              }}
            >
              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                  <Icon icon={PHASE_SVG_ICONS[matchedProject.phase]} size={16} color={c.accent} />
                  <Text style={{ color: c.foreground, fontSize: smFont, fontWeight: "600" }}>
                    {formatPhaseLabel(matchedProject.phase, zh)}
                  </Text>
                </View>
                <Text style={{ color: c.foreground, fontSize: baseFont, fontWeight: "600" }}>
                  {matchedProject.progress}%
                </Text>
              </View>
              <View
                style={{
                  height: 6,
                  borderRadius: 2,
                  backgroundColor: c.surface0,
                  overflow: "hidden",
                }}
              >
                <View
                  style={{
                    width: `${matchedProject.progress}%`,
                    height: "100%",
                    backgroundColor:
                      matchedProject.phase === "full_moon" ? c.statusSuccess : c.accent,
                  }}
                />
              </View>
              <Text style={{ color: c.foregroundMuted, fontSize: Math.max(11, smFont - 1) }}>
                {matchedProject.lastProgressAt
                  ? (() => {
                      const days = computeDaysSinceLastProgress(matchedProject);
                      if (days === 0) return zh ? "最近推进：今日" : "Updated today";
                      return zh ? `最近推进：${days} 天前` : `Last pushed ${days}d ago`;
                    })()
                  : zh
                    ? "尚无推进记录"
                    : "No updates yet"}
              </Text>
            </View>

            {/* Project Pending Proposals */}
            {projectProposals.length > 0 ? (
              <View
                style={{
                  backgroundColor: c.surface1,
                  borderWidth: 1,
                  borderColor: withAlpha(c.accent, dark ? 0.5 : 0.4),
                  borderRadius: 6,
                  padding: 10,
                  gap: 8,
                }}
              >
                <Text style={{ color: c.foreground, fontSize: smFont, fontWeight: "600" }}>
                  {zh ? `待确认进展（${projectProposals.length}）` : `Pending (${projectProposals.length})`}
                </Text>
                {projectProposals.map((prop) => (
                  <View key={prop.id} style={{ gap: 6, paddingTop: 4, borderTopWidth: 1, borderTopColor: c.border }}>
                    <Text numberOfLines={2} style={{ color: c.foreground, fontSize: smFont }}>
                      {prop.title}
                    </Text>
                    <View style={{ flexDirection: "row", gap: 6 }}>
                      <Pressable
                        accessibilityRole="button"
                        onPress={() =>
                          void mutations.reviewProposal.mutateAsync({
                            proposalId: prop.id,
                            action: "accept",
                          })
                        }
                        style={[
                          {
                            flex: 1,
                            paddingVertical: 5,
                            borderRadius: 4,
                            backgroundColor: c.accent,
                            alignItems: "center",
                          },
                          NO_OUTLINE_WEB,
                          WEB_CURSOR_POINTER,
                        ]}
                      >
                        <Text style={{ color: c.accentForeground, fontSize: 11, fontWeight: "600" }}>
                          {zh ? "采纳" : "Accept"}
                        </Text>
                      </Pressable>
                      <Pressable
                        accessibilityRole="button"
                        onPress={() =>
                          void mutations.reviewProposal.mutateAsync({
                            proposalId: prop.id,
                            action: "dismiss",
                          })
                        }
                        style={[
                          {
                            flex: 1,
                            paddingVertical: 5,
                            borderRadius: 4,
                            borderWidth: 1,
                            borderColor: c.border,
                            backgroundColor: c.surface0,
                            alignItems: "center",
                          },
                          NO_OUTLINE_WEB,
                          WEB_CURSOR_POINTER,
                        ]}
                      >
                        <Text style={{ color: c.foregroundMuted, fontSize: 11 }}>
                          {zh ? "忽略" : "Dismiss"}
                        </Text>
                      </Pressable>
                    </View>
                  </View>
                ))}
              </View>
            ) : null}

            {/* Quick Check-in */}
            <View
              style={{
                backgroundColor: c.surface1,
                borderWidth: 1,
                borderColor: c.border,
                borderRadius: 6,
                padding: 12,
                gap: 8,
              }}
            >
              <Text style={{ color: c.foregroundMuted, fontSize: smFont, fontWeight: "600" }}>
                {zh ? "快捷记一笔" : "Quick check-in"}
              </Text>
              <TextInput
                testID="workspace-quick-title"
                value={quickTitle}
                onChangeText={setQuickTitle}
                placeholder={zh ? "记录本次阶段进展…" : "Summarize progress..."}
                placeholderTextColor={c.foregroundMuted}
                style={[
                  {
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
              <View style={{ flexDirection: "row", gap: 8 }}>
                <TextInput
                  testID="workspace-quick-progress"
                  value={quickProgress}
                  onChangeText={setQuickProgress}
                  placeholder={zh ? `${matchedProject.progress}%` : `${matchedProject.progress}%`}
                  placeholderTextColor={c.foregroundMuted}
                  keyboardType="numeric"
                  style={[
                    {
                      width: 78,
                      borderWidth: 1,
                      borderColor: c.border,
                      borderRadius: 4,
                      backgroundColor: c.surface0,
                      color: c.foreground,
                      fontSize: smFont,
                      paddingHorizontal: 9,
                      paddingVertical: 6,
                    },
                    NO_OUTLINE_WEB,
                  ]}
                />
                <Pressable
                  testID="workspace-quick-submit"
                  accessibilityRole="button"
                  disabled={mutations.logProgress.isPending || !quickTitle.trim()}
                  onPress={() => void handleQuickLog()}
                  style={[
                    {
                      flex: 1,
                      paddingVertical: 7,
                      borderRadius: 4,
                      backgroundColor: c.accent,
                      alignItems: "center",
                      justifyContent: "center",
                      opacity: mutations.logProgress.isPending || !quickTitle.trim() ? 0.55 : 1,
                    },
                    NO_OUTLINE_WEB,
                    WEB_CURSOR_POINTER,
                  ]}
                >
                  <Text style={{ color: c.accentForeground, fontSize: smFont, fontWeight: "600" }}>
                    {zh ? "保存进展" : "Log"}
                  </Text>
                </Pressable>
              </View>
            </View>

            {/* Milestones */}
            {projectMilestones.length > 0 ? (
              <View style={{ gap: 6 }}>
                <Text style={{ color: c.foregroundMuted, fontSize: smFont, fontWeight: "600" }}>
                  {zh ? "里程碑" : "Milestones"} ({projectMilestones.filter((m) => m.status === "done").length}/{projectMilestones.length})
                </Text>
                {projectMilestones.map((ms) => (
                  <Pressable
                    key={ms.id}
                    accessibilityRole="button"
                    onPress={() =>
                      void mutations.upsertMilestone.mutateAsync({
                        id: ms.id,
                        projectId: matchedProject.id,
                        title: ms.title,
                        status: nextStatus(ms.status),
                      })
                    }
                    style={[
                      {
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 8,
                        paddingHorizontal: 9,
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
                    <Icon
                      name={
                        ms.status === "done"
                          ? "CircleCheck"
                          : ms.status === "in_progress"
                            ? "CircleDot"
                            : "Circle"
                      }
                      size={14}
                      color={
                        ms.status === "done"
                          ? c.statusSuccess
                          : ms.status === "in_progress"
                            ? c.accent
                            : c.foregroundMuted
                      }
                    />
                    <Text
                      numberOfLines={1}
                      style={{
                        color: ms.status === "done" ? c.foregroundMuted : c.foreground,
                        fontSize: smFont,
                        textDecorationLine: ms.status === "done" ? "line-through" : "none",
                        flex: 1,
                      }}
                    >
                      {ms.title}
                    </Text>
                  </Pressable>
                ))}
              </View>
            ) : null}

            {/* Recent Entries */}
            <View style={{ gap: 6 }}>
              <Text style={{ color: c.foregroundMuted, fontSize: smFont, fontWeight: "600" }}>
                {zh ? "近期记录" : "Recent entries"}
              </Text>
              {projectEntries.length === 0 ? (
                <Text style={{ color: c.foregroundMuted, fontSize: smFont }}>
                  {zh ? "尚无进展记录。" : "No entries yet."}
                </Text>
              ) : (
                projectEntries.map((entry) => {
                  const srcLabel = formatEntrySource(entry.source, zh);
                  return (
                    <View
                      key={entry.id}
                      style={{
                        paddingHorizontal: 10,
                        paddingVertical: 7,
                        borderRadius: 4,
                        borderWidth: 1,
                        borderColor: c.border,
                        backgroundColor: withAlpha(c.surface1, dark ? 0.9 : 1),
                        gap: 2,
                      }}
                    >
                      <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 6 }}>
                        <Text style={{ color: c.foregroundMuted, fontSize: 11 }}>
                          {toDateKey(entry.occurredAt)}
                          {srcLabel ? ` · ${srcLabel}` : ""}
                        </Text>
                        {entry.progressAfter !== undefined ? (
                          <Text style={{ color: c.accent, fontSize: 11, fontWeight: "600" }}>
                            {entry.progressAfter}%
                          </Text>
                        ) : null}
                      </View>
                      <Text numberOfLines={2} style={{ color: c.foreground, fontSize: smFont }}>
                        {entry.title}
                      </Text>
                    </View>
                  );
                })
              )}
            </View>
          </>
        )}
      </ScrollView>
    </View>
  );
}
