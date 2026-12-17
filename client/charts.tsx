import type { PluginTheme } from "@getpaseo/plugin";
import { useMemo, useState } from "react";
import { Pressable, Text, View } from "react-native";
import {
  type ActivityBucket,
  type ActivityHeatmapResult,
  type ProjectTrajectorySeries,
} from "../shared/moonphase";
import { formatPhaseLabel } from "./i18n";
import { isDarkColor, NO_OUTLINE_WEB, WEB_CURSOR_POINTER, withAlpha } from "./web";

function bucketFill(level: 0 | 1 | 2 | 3 | 4, theme: PluginTheme, dark: boolean): string {
  if (level === 0) return theme.colors.surface2;
  const alphas = dark ? [0, 0.26, 0.48, 0.72, 0.96] : [0, 0.2, 0.42, 0.68, 0.92];
  return withAlpha(theme.colors.accent, alphas[level]!);
}

export interface ActivityRhythmChartProps {
  readonly heatmap: ActivityHeatmapResult;
  readonly theme: PluginTheme;
  readonly zh: boolean;
  readonly compact?: boolean;
  readonly title: string;
}

export function ActivityRhythmChart({
  heatmap,
  theme,
  zh,
  compact = false,
  title,
}: ActivityRhythmChartProps) {
  const c = theme.colors;
  const dark = isDarkColor(c.surface0);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  const activeBucket: ActivityBucket | null = useMemo(() => {
    const id = hoveredId ?? selectedId;
    if (id) {
      const found = heatmap.buckets.find((b) => b.id === id);
      if (found) return found;
    }
    for (let i = heatmap.buckets.length - 1; i >= 0; i--) {
      if (heatmap.buckets[i]!.score > 0) return heatmap.buckets[i]!;
    }
    return heatmap.buckets[heatmap.buckets.length - 1] ?? null;
  }, [heatmap.buckets, hoveredId, selectedId]);

  const first = heatmap.buckets[0];
  const mid = heatmap.buckets[Math.floor(heatmap.buckets.length / 2)];
  const last = heatmap.buckets[heatmap.buckets.length - 1];
  const smFont = theme.fontSize?.sm ?? 12;
  const baseFont = theme.fontSize?.base ?? 14;

  const summaryText = activeBucket
    ? `${activeBucket.startDate === activeBucket.endDate ? activeBucket.startDate : `${activeBucket.startDate} ~ ${activeBucket.endDate}`}  ·  ${
        zh
          ? `${activeBucket.entries} 条进展 / ${activeBucket.milestones} 里程碑 / ${activeBucket.pulses} 次会话`
          : `${activeBucket.entries} updates · ${activeBucket.milestones} milestones · ${activeBucket.pulses} sessions`
      }`
    : zh
      ? "暂无活跃数据"
      : "No activity yet";

  return (
    <View
      testID="moonphase-rhythm-chart"
      style={{
        flex: 1,
        backgroundColor: c.surface1,
        borderWidth: 1,
        borderColor: c.border,
        borderRadius: 6,
        padding: compact ? 12 : 16,
        justifyContent: "space-between",
        gap: 12,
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
        <Text
          style={{
            color: c.foreground,
            fontSize: baseFont,
            fontWeight: "600",
          }}
        >
          {title}
        </Text>
        <Text
          style={{
            color: c.foregroundMuted,
            fontSize: smFont,
          }}
        >
          {zh
            ? `${heatmap.totalEntries} 条进展 · ${heatmap.activeBuckets}/${heatmap.buckets.length} 活跃时段`
            : `${heatmap.totalEntries} updates · ${heatmap.activeBuckets}/${heatmap.buckets.length} active`}
        </Text>
      </View>

      <View
        style={{
          flexDirection: "row",
          alignItems: "flex-end",
          gap: heatmap.buckets.length > 20 ? 3 : 4,
          height: compact ? 64 : 76,
          paddingTop: 4,
        }}
      >
        {heatmap.buckets.map((bucket) => {
          const isCurrent = activeBucket?.id === bucket.id;
          const heightPct =
            bucket.level === 0
              ? 18
              : bucket.level === 1
                ? 36
                : bucket.level === 2
                  ? 56
                  : bucket.level === 3
                    ? 78
                    : 100;
          return (
            <Pressable
              key={bucket.id}
              testID={`rhythm-bucket-${bucket.id}`}
              accessibilityRole="button"
              accessibilityLabel={`${bucket.startDate}: ${bucket.entries} updates`}
              onPress={() => setSelectedId((prev) => (prev === bucket.id ? null : bucket.id))}
              onPointerEnter={() => setHoveredId(bucket.id)}
              onPointerLeave={() => setHoveredId((prev) => (prev === bucket.id ? null : prev))}
              style={[
                {
                  flex: 1,
                  height: "100%",
                  justifyContent: "flex-end",
                },
                NO_OUTLINE_WEB,
                WEB_CURSOR_POINTER,
              ]}
            >
              <View
                style={{
                  width: "100%",
                  height: `${heightPct}%`,
                  minHeight: 8,
                  borderRadius: 2,
                  backgroundColor: bucketFill(bucket.level, theme, dark),
                  borderWidth: isCurrent ? 1 : 0,
                  borderColor: isCurrent ? c.foreground : "transparent",
                }}
              />
            </Pressable>
          );
        })}
      </View>

      <View
        style={{
          flexDirection: "row",
          justifyContent: "space-between",
          alignItems: "center",
        }}
      >
        <Text style={{ color: c.foregroundMuted, fontSize: Math.max(11, smFont - 1) }}>
          {first?.label ?? ""}
        </Text>
        <Text style={{ color: c.foregroundMuted, fontSize: Math.max(11, smFont - 1) }}>
          {mid && mid.id !== first?.id && mid.id !== last?.id ? mid.label : ""}
        </Text>
        <Text style={{ color: c.foregroundMuted, fontSize: Math.max(11, smFont - 1) }}>
          {last?.label ?? ""}
        </Text>
      </View>

      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          flexWrap: "wrap",
          gap: 8,
          paddingTop: 8,
          borderTopWidth: 1,
          borderTopColor: c.border,
        }}
      >
        <Text
          numberOfLines={1}
          style={{
            color: c.foregroundMuted,
            fontSize: smFont,
            flex: 1,
            minWidth: 160,
          }}
        >
          {summaryText}
        </Text>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
          <Text style={{ color: c.foregroundMuted, fontSize: Math.max(11, smFont - 1) }}>
            {zh ? "少" : "Less"}
          </Text>
          {([0, 1, 2, 3, 4] as const).map((lvl) => (
            <View
              key={lvl}
              style={{
                width: 9,
                height: 9,
                borderRadius: 2,
                backgroundColor: bucketFill(lvl, theme, dark),
              }}
            />
          ))}
          <Text style={{ color: c.foregroundMuted, fontSize: Math.max(11, smFont - 1) }}>
            {zh ? "多" : "More"}
          </Text>
        </View>
      </View>
    </View>
  );
}

export interface ProgressTrajectoryChartProps {
  readonly series: ProjectTrajectorySeries | null;
  readonly candidates?: readonly { readonly id: string; readonly name: string; readonly progress: number }[];
  readonly selectedProjectId?: string | null;
  readonly onSelectProject?: (projectId: string) => void;
  readonly theme: PluginTheme;
  readonly zh: boolean;
  readonly compact?: boolean;
  readonly title: string;
}

export function ProgressTrajectoryChart({
  series,
  candidates,
  selectedProjectId,
  onSelectProject,
  theme,
  zh,
  compact = false,
  title,
}: ProgressTrajectoryChartProps) {
  const c = theme.colors;
  const dark = isDarkColor(c.surface0);
  const [activeIdx, setActiveIdx] = useState<number | null>(null);
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const smFont = theme.fontSize?.sm ?? 12;
  const baseFont = theme.fontSize?.base ?? 14;

  const points = series?.points ?? [];
  const chosenIndex =
    hoveredIdx !== null
      ? hoveredIdx
      : activeIdx !== null && activeIdx < points.length
        ? activeIdx
        : points.length - 1;
  const focusedPoint = chosenIndex >= 0 ? points[chosenIndex] : undefined;

  const deltaLabel =
    series && series.delta !== 0
      ? `${series.delta > 0 ? "+" : ""}${series.delta}%`
      : series
        ? "0%"
        : "";

  return (
    <View
      testID="moonphase-trajectory-chart"
      style={{
        flex: 1,
        backgroundColor: c.surface1,
        borderWidth: 1,
        borderColor: c.border,
        borderRadius: 6,
        padding: compact ? 12 : 16,
        justifyContent: "space-between",
        gap: 12,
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
        <Text
          style={{
            color: c.foreground,
            fontSize: baseFont,
            fontWeight: "600",
          }}
        >
          {title}
        </Text>
        {series ? (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <Text style={{ color: c.foreground, fontSize: smFont, fontWeight: "600" }}>
              {series.currentProgress}%
            </Text>
            <Text
              style={{
                color:
                  series.delta > 0
                    ? c.statusSuccess
                    : series.delta < 0
                      ? c.statusWarning
                      : c.foregroundMuted,
                fontSize: smFont,
              }}
            >
              {zh ? `本周期 ${deltaLabel}` : `${deltaLabel} in span`}
            </Text>
          </View>
        ) : null}
      </View>

      {candidates && candidates.length > 1 && onSelectProject ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
          {candidates.slice(0, 4).map((item) => {
            const active = item.id === selectedProjectId;
            return (
              <Pressable
                key={item.id}
                testID={`trajectory-project-${item.id}`}
                accessibilityRole="button"
                onPress={() => {
                  setActiveIdx(null);
                  onSelectProject(item.id);
                }}
                style={[
                  {
                    paddingHorizontal: 8,
                    paddingVertical: 3,
                    borderRadius: 4,
                    borderWidth: 1,
                    borderColor: active ? c.accent : c.border,
                    backgroundColor: active ? withAlpha(c.accent, dark ? 0.22 : 0.12) : c.surface2,
                  },
                  NO_OUTLINE_WEB,
                  WEB_CURSOR_POINTER,
                ]}
              >
                <Text
                  numberOfLines={1}
                  style={{
                    color: active ? c.foreground : c.foregroundMuted,
                    fontSize: Math.max(11, smFont - 1),
                    fontWeight: active ? "600" : "400",
                    maxWidth: 148,
                  }}
                >
                  {item.name} · {item.progress}%
                </Text>
              </Pressable>
            );
          })}
        </View>
      ) : null}

      {!series || points.length === 0 ? (
        <View
          style={{
            height: compact ? 80 : 92,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Text style={{ color: c.foregroundMuted, fontSize: smFont }}>
            {zh ? "记录进展后即可查看跨月进度走势。" : "Log progress checkpoints to trace long-term trajectory."}
          </Text>
        </View>
      ) : (
        <View style={{ gap: 8 }}>
          <View style={{ position: "relative", height: compact ? 76 : 90 }}>
            {/* Exact 0% / 50% / 100% guides aligned strictly to bar geometry */}
            <View
              pointerEvents="none"
              style={{
                position: "absolute",
                left: 0,
                top: 0,
                bottom: 0,
                width: 30,
                justifyContent: "space-between",
                alignItems: "flex-end",
              }}
            >
              <Text style={{ color: c.foregroundMuted, fontSize: 10, lineHeight: 10 }}>100%</Text>
              <Text style={{ color: c.foregroundMuted, fontSize: 10, lineHeight: 10 }}>50%</Text>
              <Text style={{ color: c.foregroundMuted, fontSize: 10, lineHeight: 10 }}>0%</Text>
            </View>

            <View
              style={{
                position: "relative",
                flex: 1,
                marginLeft: 36,
              }}
            >
              <View
                pointerEvents="none"
                style={{
                  position: "absolute",
                  left: 0,
                  right: 0,
                  top: 0,
                  height: 1,
                  backgroundColor: withAlpha(c.border, 0.7),
                }}
              />
              <View
                pointerEvents="none"
                style={{
                  position: "absolute",
                  left: 0,
                  right: 0,
                  top: "50%",
                  height: 1,
                  backgroundColor: withAlpha(c.border, 0.7),
                }}
              />
              <View
                pointerEvents="none"
                style={{
                  position: "absolute",
                  left: 0,
                  right: 0,
                  bottom: 0,
                  height: 1,
                  backgroundColor: withAlpha(c.border, 0.9),
                }}
              />

              <View
                style={{
                  flex: 1,
                  flexDirection: "row",
                  alignItems: "flex-end",
                  gap: points.length > 10 ? 4 : 6,
                }}
              >
                {points.map((pt, idx) => {
                  const isSelected = idx === chosenIndex;
                  const barHeight = Math.max(4, pt.progress);
                  return (
                    <Pressable
                      key={`${pt.date}-${idx}`}
                      testID={`trajectory-point-${idx}`}
                      accessibilityRole="button"
                      accessibilityLabel={`${pt.date}: ${pt.progress}%`}
                      onPress={() => setActiveIdx(idx)}
                      onPointerEnter={() => setHoveredIdx(idx)}
                      onPointerLeave={() => setHoveredIdx((prev) => (prev === idx ? null : prev))}
                      style={[
                        {
                          flex: 1,
                          height: "100%",
                          justifyContent: "flex-end",
                          alignItems: "center",
                        },
                        NO_OUTLINE_WEB,
                        WEB_CURSOR_POINTER,
                      ]}
                    >
                      <View
                        style={{
                          width: "100%",
                          height: `${barHeight}%`,
                          backgroundColor: isSelected
                            ? c.accent
                            : pt.isRecorded
                              ? withAlpha(c.accent, dark ? 0.68 : 0.58)
                              : withAlpha(c.accent, dark ? 0.3 : 0.24),
                          borderTopLeftRadius: 2,
                          borderTopRightRadius: 2,
                          borderTopWidth: pt.isRecorded || isSelected ? 2 : 0,
                          borderTopColor: isSelected ? c.foreground : c.accent,
                        }}
                      />
                    </Pressable>
                  );
                })}
              </View>
            </View>
          </View>

          <View
            style={{
              flexDirection: "row",
              justifyContent: "space-between",
              marginLeft: 36,
            }}
          >
            <Text style={{ color: c.foregroundMuted, fontSize: Math.max(11, smFont - 1) }}>
              {points[0]?.label ?? ""}
            </Text>
            <Text style={{ color: c.foregroundMuted, fontSize: Math.max(11, smFont - 1) }}>
              {points.length > 2 ? points[Math.floor(points.length / 2)]?.label ?? "" : ""}
            </Text>
            <Text style={{ color: c.foregroundMuted, fontSize: Math.max(11, smFont - 1) }}>
              {points[points.length - 1]?.label ?? ""}
            </Text>
          </View>

          <View
            style={{
              paddingTop: 8,
              borderTopWidth: 1,
              borderTopColor: c.border,
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 8,
            }}
          >
            <Text
              numberOfLines={1}
              style={{
                color: c.foregroundMuted,
                fontSize: smFont,
                flex: 1,
              }}
            >
              {focusedPoint
                ? `${focusedPoint.date}  ·  ${formatPhaseLabel(focusedPoint.phase, zh, true)} ${focusedPoint.progress}%${
                    focusedPoint.note ? `  ·  ${focusedPoint.note}` : ""
                  }`
                : ""}
            </Text>
          </View>
        </View>
      )}
    </View>
  );
}
