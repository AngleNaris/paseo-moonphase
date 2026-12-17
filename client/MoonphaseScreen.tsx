import { type PluginScreenProps, useTranslation } from "@getpaseo/plugin/client";
import { Icon, Loading, ScrollView } from "@getpaseo/plugin/client/ui";
import { useEffect, useMemo, useRef, useState } from "react";
import { Text, View } from "react-native";
import { MOON_PHASE_META } from "../shared/moonphase";
import { isZhLocale, moonphaseMessages } from "./i18n";
import {
  MOONPHASE_ORBIT_EMBLEM,
  PHASE_SVG_ICONS,
  SORT_ASC_ICON,
  SORT_DESC_ICON,
} from "./icons";
import {
  defaultSortDirection,
  groups,
  isProjectCompleted,
  projectProgress,
  readableUpdate,
  shortDate,
  sortProjects,
  type ProjectBucket,
  type ProjectSortKey,
  type SortDirection,
} from "./progress";
import { Action, ink, Notice, ProjectReadout, typeScale } from "./ProjectReadout";
import { useMoonphaseState } from "./store";
import { TrackingPicker } from "./TrackingPicker";
import { isDarkColor, TABULAR_NUMS, webScrollbarStyle, withAlpha } from "./web";

const SORT_OPTIONS: readonly { key: ProjectSortKey; zh: string; en: string }[] = [
  { key: "recent", zh: "最近更新", en: "Recent" },
  { key: "progress", zh: "进度", en: "Progress" },
  { key: "name", zh: "名称", en: "Name" },
];

export function MoonphaseScreen({
  host,
  theme,
  layout,
  params,
  nowMs,
}: PluginScreenProps & { nowMs?: number }) {
  const zh = isZhLocale(useTranslation(moonphaseMessages).locale);
  const query = useMoonphaseState(host.id);
  const state = query.data;
  const c = theme.colors;
  const f = theme.fontSize;
  const t = typeScale(f);
  const dark = isDarkColor(c.surface0);
  const [width, setWidth] = useState(0);
  const [manage, showManager] = useState(false);
  const [bucket, setBucket] = useState<ProjectBucket>("active");
  const [sortKey, setSortKey] = useState<ProjectSortKey>("recent");
  const [sortDir, setSortDir] = useState<SortDirection>("desc");
  const [selectionByTab, setSelectionByTab] = useState<Partial<Record<ProjectBucket, string>>>(() =>
    params.projectId ? { active: params.projectId } : {},
  );
  const compact = layout.compact || (width > 0 && width < 800);
  const inset = compact ? 12 : width < 1060 ? 16 : 20;
  const now = new Date(nowMs ?? query.dataUpdatedAt);

  const allProjects = useMemo(
    () =>
      state
        ? state.projects
            .filter((p) => p.tracked && !p.archived)
            .map((p) => projectProgress(state, p))
        : [],
    [state],
  );

  const appliedParamId = useRef<string | undefined>(undefined);

  // If opened with an explicit projectId param, route once to the tab containing that project.
  useEffect(() => {
    if (!params.projectId) {
      appliedParamId.current = undefined;
      return;
    }
    const match = allProjects.find((item) => item.project.id === params.projectId);
    if (!match || appliedParamId.current === params.projectId) return;
    appliedParamId.current = params.projectId;
    const targetBucket: ProjectBucket = isProjectCompleted(match) ? "completed" : "active";
    setBucket(targetBucket);
    setSelectionByTab((prev) =>
      prev[targetBucket] === params.projectId
        ? prev
        : { ...prev, [targetBucket]: params.projectId },
    );
  }, [params.projectId, allProjects]);

  const activeProjects = useMemo(
    () =>
      sortProjects(
        allProjects.filter((item) => !isProjectCompleted(item)),
        sortKey,
        sortDir,
        zh,
      ),
    [allProjects, sortKey, sortDir, zh],
  );

  const completedProjects = useMemo(
    () =>
      sortProjects(
        allProjects.filter((item) => isProjectCompleted(item)),
        sortKey,
        sortDir,
        zh,
      ),
    [allProjects, sortKey, sortDir, zh],
  );

  const visibleProjects = bucket === "active" ? activeProjects : completedProjects;
  const selection = selectionByTab[bucket];
  const current =
    visibleProjects.find((item) => item.project.id === selection) ??
    (compact ? undefined : visibleProjects[0]);
  const currentId = current?.project.id;

  // Keep the visible timeline stable when a different project receives a newer entry.
  useEffect(() => {
    if (width && !compact && currentId && !selection) {
      setSelectionByTab((prev) => (prev[bucket] === currentId ? prev : { ...prev, [bucket]: currentId }));
    }
  }, [width, compact, currentId, selection, bucket]);

  function selectProject(id: string | undefined) {
    setSelectionByTab((prev) => ({ ...prev, [bucket]: id }));
  }

  function handleSortKeyChange(nextKey: ProjectSortKey) {
    setSortKey(nextKey);
    setSortDir(defaultSortDirection(nextKey));
  }

  function toggleSortDir() {
    setSortDir((prev) => (prev === "desc" ? "asc" : "desc"));
  }

  const problem = query.isError || !!state?.storageError;
  const accent = ink("active", c);
  const scrollStyle = webScrollbarStyle(withAlpha(c.border, dark ? 0.9 : 0.78));
  const otherBucket: ProjectBucket = bucket === "active" ? "completed" : "active";
  const otherCount = otherBucket === "active" ? activeProjects.length : completedProjects.length;

  const sortDirLabel = zh
    ? sortDir === "desc"
      ? "当前降序，点击切换为升序"
      : "当前升序，点击切换为降序"
    : sortDir === "desc"
      ? "Descending order. Switch to ascending"
      : "Ascending order. Switch to descending";

  return (
    <View
      testID="moonphase-overview"
      style={{ flex: 1, backgroundColor: c.surface0 }}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
    >
      {problem && (
        <View style={{ paddingHorizontal: compact ? 12 : 16, paddingTop: 10 }}>
          <Notice
            c={c}
            tone={c.statusWarning}
            text={
              state?.storageError
                ? zh
                  ? "本地记录读写异常，进度可能不完整。"
                  : "Some local records may be missing."
                : zh
                  ? "暂时无法更新，稍后会自动重试。"
                  : "Updates unavailable. Retrying automatically."
            }
          />
        </View>
      )}
      {!state && query.isLoading && <Loading />}
      {manage && state ? (
        <TrackingPicker
          key={host.id}
          hostId={host.id}
          state={state}
          c={c}
          f={f}
          zh={zh}
          compact={compact}
          close={() => showManager(false)}
        />
      ) : (
        <View style={{ flex: 1, width: "100%" }}>
          {compact && current && (
            <View
              testID="moonphase-compact-bar"
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 8,
                minHeight: 42,
                paddingVertical: 6,
                paddingHorizontal: 12,
                borderBottomWidth: 1,
                borderBottomColor: c.border,
                backgroundColor: dark ? withAlpha(c.surface1, 0.38) : c.surface0,
              }}
            >
              <Action
                c={c}
                variant="surface"
                onPress={() => selectProject(undefined)}
                accessibilityLabel={zh ? "返回项目列表" : "Back to projects"}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 5,
                  height: 28,
                  paddingHorizontal: 9,
                }}
              >
                <Icon name="ArrowLeft" size={14} color={c.foreground} />
                <Text style={{ fontSize: t.sm + 0.5, fontWeight: "500", color: c.foreground }}>
                  {zh ? "项目列表" : "Projects"}
                </Text>
              </Action>
              <View style={{ flex: 1 }} />
              {state && !!allProjects.length && (
                <Action
                  c={c}
                  variant="surface"
                  testID="manage-projects-button"
                  accessibilityLabel={zh ? "管理项目" : "Manage projects"}
                  onPress={() => showManager(true)}
                  style={{
                    width: 28,
                    height: 28,
                    padding: 0,
                    alignItems: "center",
                    justifyContent: "center",
                    flexShrink: 0,
                  }}
                >
                  <Icon name="FolderOpen" size={14} color={accent} />
                </Action>
              )}
            </View>
          )}

          {state && !allProjects.length && (
            <View
              testID="moonphase-empty-state"
              style={{
                flex: 1,
                justifyContent: "center",
                alignItems: "center",
                padding: 24,
                gap: 12,
              }}
            >
              <Icon icon={MOONPHASE_ORBIT_EMBLEM} size={56} color={accent} />
              <Text
                style={{
                  fontSize: t.lg + 1,
                  fontWeight: "600",
                  color: c.foreground,
                  marginTop: 2,
                }}
              >
                {zh ? "选择要跟踪的项目" : "Choose projects to follow"}
              </Text>
              <Text
                style={{
                  fontSize: t.base - 0.5,
                  textAlign: "center",
                  color: c.foregroundMuted,
                  lineHeight: 20,
                  maxWidth: 340,
                }}
              >
                {zh
                  ? "选中后即可查看已有记录，后续进展会自动更新。"
                  : "View saved history and follow new updates automatically."}
              </Text>
              <Action
                c={c}
                variant="primary"
                onPress={() => showManager(true)}
                style={{
                  marginTop: 2,
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 7,
                  paddingVertical: 8,
                  paddingHorizontal: 18,
                }}
              >
                <Icon name="FolderOpen" size={14} color={c.accentForeground} />
                <Text style={{ color: c.accentForeground, fontSize: t.base - 0.5, fontWeight: "600" }}>
                  {zh ? "管理项目" : "Manage projects"}
                </Text>
              </Action>
            </View>
          )}

          {!!allProjects.length && (
            <View style={{ flex: 1, flexDirection: "row" }}>
              {(!compact || !current) && (
                <View
                  testID="moonphase-sidebar"
                  style={{
                    width: compact ? "100%" : "26%",
                    minWidth: compact ? 0 : 264,
                    maxWidth: compact ? undefined : 332,
                    backgroundColor: dark ? withAlpha(c.surface1, 0.58) : c.surface1,
                    borderRightWidth: compact ? 0 : 1,
                    borderRightColor: c.border,
                  }}
                >
                  <View
                    style={{
                      paddingHorizontal: 12,
                      paddingTop: compact ? 10 : 12,
                      paddingBottom: 9,
                      gap: 6,
                      borderBottomWidth: 1,
                      borderBottomColor: c.border,
                    }}
                  >
                    <View
                      testID="moonphase-tab-bar"
                      style={{ flexDirection: "row", alignItems: "center", gap: 6 }}
                    >
                      <View
                        testID="moonphase-status-tabs"
                        accessibilityRole="tablist"
                        style={{
                          flex: 1,
                          minWidth: 0,
                          flexDirection: "row",
                          gap: 2,
                          padding: 2,
                          borderRadius: 6,
                          borderWidth: 1,
                          borderColor: c.border,
                          backgroundColor: dark ? withAlpha(c.surface0, 0.72) : c.surface2,
                        }}
                      >
                        {(
                          [
                            {
                              id: "active" as const,
                              label: zh ? "进行中" : "In progress",
                              count: activeProjects.length,
                            },
                            {
                              id: "completed" as const,
                              label: zh ? "已完成" : "Completed",
                              count: completedProjects.length,
                            },
                          ] as const
                        ).map((tab) => {
                          const selected = bucket === tab.id;
                          return (
                            <Action
                              key={tab.id}
                              c={c}
                              variant="tab"
                              selected={selected}
                              testID={"tab-" + tab.id}
                              accessibilityRole="tab"
                              accessibilityState={{ selected }}
                              onPress={() => setBucket(tab.id)}
                              style={{
                                flex: 1,
                                minWidth: 0,
                                height: 24,
                                flexDirection: "row",
                                alignItems: "center",
                                justifyContent: "center",
                                gap: 4,
                                paddingHorizontal: 5,
                              }}
                            >
                              <Text
                                numberOfLines={1}
                                style={{
                                  fontSize: t.sm,
                                  fontWeight: selected ? "600" : "500",
                                  color: selected ? c.foreground : c.foregroundMuted,
                                }}
                              >
                                {tab.label}
                              </Text>
                              <Text
                                style={[
                                  TABULAR_NUMS,
                                  {
                                    fontSize: t.xs,
                                    fontWeight: "600",
                                    color: selected ? accent : withAlpha(c.foregroundMuted, 0.8),
                                  },
                                ]}
                              >
                                {tab.count}
                              </Text>
                            </Action>
                          );
                        })}
                      </View>
                      {state && (
                        <Action
                          c={c}
                          variant="surface"
                          testID="manage-projects-button"
                          accessibilityLabel={zh ? "管理项目" : "Manage projects"}
                          onPress={() => showManager(true)}
                          style={{
                            width: 30,
                            height: 30,
                            padding: 0,
                            alignItems: "center",
                            justifyContent: "center",
                            flexShrink: 0,
                          }}
                        >
                          <Icon name="FolderOpen" size={14} color={accent} />
                        </Action>
                      )}
                    </View>

                    <View
                      testID="moonphase-sort-bar"
                      style={{ flexDirection: "row", alignItems: "center", gap: 6 }}
                    >
                      <View
                        accessibilityRole="radiogroup"
                        accessibilityLabel={zh ? "排序方式" : "Sort order"}
                        style={{
                          flex: 1,
                          minWidth: 0,
                          flexDirection: "row",
                          gap: 2,
                          padding: 2,
                          borderRadius: 6,
                          borderWidth: 1,
                          borderColor: c.border,
                          backgroundColor: dark ? withAlpha(c.surface0, 0.52) : c.surface2,
                        }}
                      >
                        {SORT_OPTIONS.map((opt) => {
                          const checked = sortKey === opt.key;
                          return (
                            <Action
                              key={opt.key}
                              c={c}
                              variant="tab"
                              selected={checked}
                              testID={"sort-" + opt.key}
                              accessibilityRole="radio"
                              accessibilityState={{ checked }}
                              onPress={() => handleSortKeyChange(opt.key)}
                              style={{
                                flex: 1,
                                minWidth: 0,
                                height: 24,
                                alignItems: "center",
                                justifyContent: "center",
                                paddingHorizontal: 4,
                              }}
                            >
                              <Text
                                numberOfLines={1}
                                style={{
                                  fontSize: t.xs,
                                  fontWeight: checked ? "600" : "500",
                                  color: checked ? c.foreground : c.foregroundMuted,
                                }}
                              >
                                {zh ? opt.zh : opt.en}
                              </Text>
                            </Action>
                          );
                        })}
                      </View>
                      <Action
                        c={c}
                        variant="surface"
                        testID="sort-direction"
                        accessibilityLabel={sortDirLabel}
                        onPress={toggleSortDir}
                        style={{
                          width: 30,
                          height: 30,
                          padding: 0,
                          alignItems: "center",
                          justifyContent: "center",
                        }}
                      >
                        <Icon
                          icon={sortDir === "desc" ? SORT_DESC_ICON : SORT_ASC_ICON}
                          size={14}
                          color={accent}
                        />
                      </Action>
                    </View>
                  </View>

                  <ScrollView
                    style={[{ flex: 1 }, scrollStyle]}
                    contentContainerStyle={{ paddingBottom: 8, flexGrow: 1 }}
                  >
                    {!visibleProjects.length ? (
                      <View
                        testID="moonphase-tab-empty"
                        style={{
                          flex: 1,
                          justifyContent: "center",
                          alignItems: "center",
                          paddingHorizontal: 16,
                          paddingVertical: 28,
                          gap: 8,
                        }}
                      >
                        <Text
                          style={{
                            fontSize: t.base - 0.5,
                            fontWeight: "600",
                            color: c.foreground,
                            textAlign: "center",
                          }}
                        >
                          {bucket === "active"
                            ? zh
                              ? "当前没有进行中的项目"
                              : "No projects in progress"
                            : zh
                              ? "暂无已完成项目"
                              : "No completed projects yet"}
                        </Text>
                        <Text
                          style={{
                            fontSize: t.sm,
                            lineHeight: 18,
                            color: c.foregroundMuted,
                            textAlign: "center",
                          }}
                        >
                          {bucket === "active"
                            ? zh
                              ? "已跟踪的项目均已完成。"
                              : "All followed projects are completed."
                            : zh
                              ? "进度达到 100% 或满月阶段的项目会归入此处。"
                              : "Projects at 100% or full moon appear here."}
                        </Text>
                        {otherCount > 0 && (
                          <Action
                            c={c}
                            variant="surface"
                            testID="switch-other-tab"
                            onPress={() => setBucket(otherBucket)}
                            style={{
                              marginTop: 4,
                              paddingVertical: 6,
                              paddingHorizontal: 12,
                            }}
                          >
                            <Text style={{ fontSize: t.sm, fontWeight: "500", color: c.foreground }}>
                              {otherBucket === "completed"
                                ? zh
                                  ? `查看已完成 (${otherCount})`
                                  : `View completed (${otherCount})`
                                : zh
                                  ? `查看进行中 (${otherCount})`
                                  : `View in progress (${otherCount})`}
                            </Text>
                          </Action>
                        )}
                      </View>
                    ) : (
                      <View role="navigation" accessibilityLabel={zh ? "项目列表" : "Project list"}>
                        {visibleProjects.map((item) => {
                        const { project, status, percent, latest, date } = item;
                        const active = current?.project.id === project.id;
                        const color = ink(status, c);
                        const phaseLabel = zh
                          ? MOON_PHASE_META[item.phase].zhShort
                          : MOON_PHASE_META[item.phase].enShort;
                        const showStatus =
                          status !== "active" && !(bucket === "completed" && status === "done");
                        const statusLabel = showStatus ? groups[status][zh ? 0 : 1] : "";
                        const statusTone =
                          status === "blocked" || status === "done"
                            ? color
                            : status === "updated"
                              ? color
                              : c.foregroundMuted;
                        const summaryText = latest ? readableUpdate(latest, zh) : project.summary;
                        const dateText = shortDate(date, zh, now);

                        return (
                          <Action
                            c={c}
                            variant="flat"
                            selected={active}
                            key={project.id}
                            testID={"project-row-" + project.id}
                            accessibilityState={{ selected: active }}
                            onPress={() => selectProject(project.id)}
                            style={{
                              gap: 3,
                              paddingHorizontal: 12,
                              paddingVertical: 8,
                              borderBottomWidth: 1,
                              borderBottomColor: active
                                ? withAlpha(accent, dark ? 0.34 : 0.26)
                                : withAlpha(c.border, dark ? 0.52 : 0.65),
                            }}
                          >
                            <View
                              testID={"row-head-" + project.id}
                              style={{ flexDirection: "row", alignItems: "center", gap: 7 }}
                            >
                              <View
                                accessibilityLabel={phaseLabel}
                                style={{
                                  width: 15,
                                  height: 15,
                                  alignItems: "center",
                                  justifyContent: "center",
                                  flexShrink: 0,
                                }}
                              >
                                <Icon icon={PHASE_SVG_ICONS[item.phase]} size={15} color={color} />
                              </View>
                              <Text
                                numberOfLines={1}
                                style={{
                                  flex: 1,
                                  minWidth: 0,
                                  color: c.foreground,
                                  fontWeight: "600",
                                  fontSize: t.base - 0.5,
                                  lineHeight: 19,
                                }}
                              >
                                {project.name}
                              </Text>
                              {percent !== null && (
                                <Text
                                  style={[
                                    TABULAR_NUMS,
                                    { fontSize: t.sm + 0.5, fontWeight: "600", color },
                                  ]}
                                >
                                  {percent}%
                                </Text>
                              )}
                            </View>
                            {showStatus ? (
                              <>
                                {!!summaryText && (
                                  <Text
                                    numberOfLines={1}
                                    style={{
                                      fontSize: t.sm,
                                      lineHeight: 16,
                                      color: c.foregroundMuted,
                                    }}
                                  >
                                    {summaryText}
                                  </Text>
                                )}
                                <View
                                  testID={"row-meta-" + project.id}
                                  style={{ flexDirection: "row", alignItems: "center", gap: 6 }}
                                >
                                  <Text
                                    style={{
                                      fontSize: t.xs,
                                      lineHeight: 15,
                                      color: statusTone,
                                      fontWeight:
                                        status === "blocked" || status === "done" ? "600" : "500",
                                    }}
                                  >
                                    {statusLabel}
                                  </Text>
                                  <View style={{ flex: 1 }} />
                                  {!!dateText && (
                                    <Text
                                      style={[
                                        TABULAR_NUMS,
                                        { fontSize: t.xs, lineHeight: 15, color: c.foregroundMuted },
                                      ]}
                                    >
                                      {dateText}
                                    </Text>
                                  )}
                                </View>
                              </>
                            ) : (
                              (!!summaryText || !!dateText) && (
                                <View
                                  testID={"row-meta-" + project.id}
                                  style={{ flexDirection: "row", alignItems: "center", gap: 8 }}
                                >
                                  {summaryText ? (
                                    <Text
                                      numberOfLines={1}
                                      style={{
                                        flex: 1,
                                        minWidth: 0,
                                        fontSize: t.sm,
                                        lineHeight: 16,
                                        color: c.foregroundMuted,
                                      }}
                                    >
                                      {summaryText}
                                    </Text>
                                  ) : (
                                    <View style={{ flex: 1 }} />
                                  )}
                                  {!!dateText && (
                                    <Text
                                      style={[
                                        TABULAR_NUMS,
                                        {
                                          fontSize: t.xs,
                                          lineHeight: 16,
                                          color: c.foregroundMuted,
                                          flexShrink: 0,
                                        },
                                      ]}
                                    >
                                      {dateText}
                                    </Text>
                                  )}
                                </View>
                              )
                            )}
                          </Action>
                        );
                      })}
                      </View>
                    )}
                  </ScrollView>
                </View>
              )}
              {current ? (
                <ScrollView
                  key={current.project.id}
                  style={[{ flex: 1, minWidth: 0 }, scrollStyle]}
                  contentContainerStyle={{
                    paddingHorizontal: inset,
                    paddingTop: compact ? 10 : 12,
                    paddingBottom: 28,
                  }}
                >
                  <ProjectReadout
                    item={current}
                    c={c}
                    f={f}
                    zh={zh}
                    now={now}
                    compact={compact || width < 920}
                    side={!compact && width >= 1060}
                  />
                </ScrollView>
              ) : (
                !compact && (
                  <View
                    style={{
                      flex: 1,
                      minWidth: 0,
                      alignItems: "center",
                      justifyContent: "center",
                      padding: 24,
                      gap: 10,
                    }}
                  >
                    <Icon
                      icon={MOONPHASE_ORBIT_EMBLEM}
                      size={44}
                      color={withAlpha(accent, dark ? 0.65 : 0.55)}
                    />
                    <Text style={{ fontSize: t.base - 0.5, color: c.foregroundMuted }}>
                      {bucket === "active"
                        ? zh
                          ? "当前没有进行中的项目"
                          : "No projects in progress"
                        : zh
                          ? "暂无已完成项目"
                          : "No completed projects yet"}
                    </Text>
                  </View>
                )
              )}
            </View>
          )}
        </View>
      )}
    </View>
  );
}
