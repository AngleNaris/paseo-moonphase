import type { PluginScreenProps } from "@getpaseo/plugin/client";
import { Icon } from "@getpaseo/plugin/client/ui";
import { useEffect, useRef, useState, type ComponentProps, type ReactNode } from "react";
import { Pressable, Text, TextInput, View, type ViewStyle } from "react-native";
import type { MoonProgressEntry } from "../shared/contracts";
import { MOON_PHASE_META } from "../shared/moonphase";
import { EVENT_NODE_ICONS, PHASE_DIAL_ICONS } from "./icons";
import { groups, readableStep, readableUpdate, shortDate, type Progress } from "./progress";
import {
  COLLAPSE_DURATION_MS,
  isDarkColor,
  NO_OUTLINE_WEB,
  prefersReducedMotion,
  scheduleAfterPaint,
  TABULAR_NUMS,
  WEB_CURSOR_POINTER,
  WEB_TRANSITION_FAST,
  webChevronTransition,
  webCollapseTransition,
  withAlpha,
} from "./web";

const PANEL_HEADER_HEIGHT = 41;

export type Colors = PluginScreenProps["theme"]["colors"];
export type FontSizes = PluginScreenProps["theme"]["fontSize"];
type Props = { item: Progress; c: Colors; f?: FontSizes; zh: boolean; compact: boolean; now: Date };

export function typeScale(f?: FontSizes) {
  const base = f?.base ?? 14;
  return {
    xs: Math.max(11, Math.round((f?.sm ?? 12) - 0.5)),
    sm: f?.sm ?? 12,
    content: f?.content ?? base,
    base,
    lg: f?.lg ?? 16,
    xl: f?.xl ?? 20,
    hero: f?.["2xl"] ?? 24,
  };
}

export function ink(status: Progress["status"], c: Colors) {
  const dark = isDarkColor(c.surface0);
  switch (status) {
    case "blocked":
      return c.statusDanger;
    case "done":
      return c.statusSuccess;
    case "active":
      return dark ? "#c5b2e6" : "#654888";
    case "updated":
      return dark ? "#8eb6d4" : "#376484";
    default:
      return c.foregroundMuted;
  }
}

export type ActionVariant = "ghost" | "surface" | "primary" | "row" | "card" | "tab" | "flat";

export function Action({
  c,
  variant = "ghost",
  selected = false,
  style,
  ...props
}: ComponentProps<typeof Pressable> & {
  c: Colors;
  variant?: ActionVariant;
  selected?: boolean;
}) {
  const [focused, focus] = useState(false);
  const [hover, highlight] = useState(false);
  const dark = isDarkColor(c.surface0);
  const accent = ink("active", c);

  return (
    <Pressable
      accessibilityRole="button"
      {...props}
      onFocus={(e) => {
        focus(true);
        props.onFocus?.(e);
      }}
      onBlur={(e) => {
        focus(false);
        props.onBlur?.(e);
      }}
      onPointerEnter={(e) => {
        highlight(true);
        props.onPointerEnter?.(e);
      }}
      onPointerLeave={(e) => {
        highlight(false);
        props.onPointerLeave?.(e);
      }}
      style={(state) => {
        const activeCue = (state.pressed || hover) && !props.disabled;
        let bg: string | undefined;
        let border = "transparent";
        let borderWidth = 1;
        let borderRadius = 6;

        if (variant === "primary") {
          bg = activeCue ? withAlpha(c.accent, dark ? 0.88 : 0.9) : c.accent;
          border = focused
            ? c.foreground
            : activeCue
              ? withAlpha(c.accentForeground, 0.35)
              : c.accent;
        } else if (variant === "surface") {
          bg = activeCue ? c.surface2 : c.surface1;
          border = focused
            ? accent
            : activeCue
              ? withAlpha(accent, dark ? 0.52 : 0.42)
              : c.border;
        } else if (variant === "tab") {
          borderRadius = 4;
          if (selected) {
            bg = dark
              ? withAlpha(accent, activeCue ? 0.22 : 0.17)
              : activeCue
                ? c.surface1
                : c.surface1;
            border = focused
              ? accent
              : withAlpha(accent, dark ? (activeCue ? 0.54 : 0.4) : activeCue ? 0.46 : 0.34);
          } else {
            bg = activeCue ? withAlpha(c.foreground, dark ? 0.055 : 0.045) : "transparent";
            border = focused ? accent : "transparent";
          }
        } else if (variant === "flat") {
          borderWidth = 0;
          borderRadius = 0;
          if (selected) {
            bg = withAlpha(
              accent,
              dark
                ? activeCue || focused
                  ? 0.16
                  : 0.115
                : activeCue || focused
                  ? 0.11
                  : 0.075,
            );
          } else if (focused) {
            bg = withAlpha(accent, dark ? 0.11 : 0.07);
          } else {
            bg = activeCue ? withAlpha(c.foreground, dark ? 0.048 : 0.036) : "transparent";
          }
        } else if (variant === "row") {
          if (selected) {
            bg = withAlpha(accent, dark ? (activeCue ? 0.17 : 0.13) : activeCue ? 0.11 : 0.08);
            border = focused
              ? accent
              : withAlpha(accent, dark ? (activeCue ? 0.52 : 0.36) : activeCue ? 0.42 : 0.28);
          } else {
            bg = activeCue ? withAlpha(c.foreground, dark ? 0.045 : 0.032) : "transparent";
            border = focused
              ? withAlpha(accent, dark ? 0.72 : 0.62)
              : activeCue
                ? withAlpha(c.border, 0.85)
                : "transparent";
          }
        } else if (variant === "card") {
          if (selected) {
            bg = withAlpha(accent, dark ? (activeCue ? 0.18 : 0.14) : activeCue ? 0.11 : 0.085);
            border = focused
              ? accent
              : withAlpha(accent, dark ? (activeCue ? 0.56 : 0.42) : activeCue ? 0.44 : 0.32);
          } else {
            bg = activeCue ? c.surface1 : dark ? withAlpha(c.surface1, 0.55) : c.surface1;
            border = focused
              ? accent
              : activeCue
                ? withAlpha(accent, dark ? 0.44 : 0.34)
                : c.border;
          }
        } else {
          bg = activeCue ? withAlpha(c.foreground, dark ? 0.06 : 0.045) : "transparent";
          border = focused ? accent : activeCue ? withAlpha(c.border, 0.75) : "transparent";
        }

        const baseStyle: ViewStyle = {
          borderRadius,
          ...(borderWidth > 0 ? { borderWidth, borderColor: border } : {}),
          ...(bg !== undefined ? { backgroundColor: bg } : {}),
        };

        return [
          NO_OUTLINE_WEB,
          WEB_CURSOR_POINTER,
          WEB_TRANSITION_FAST,
          baseStyle,
          typeof style === "function" ? style(state) : style,
          variant === "flat" && focused && { borderBottomColor: accent },
          props.disabled && { opacity: 0.48 },
        ];
      }}
    />
  );
}

export function Search({
  c,
  label,
  value,
  change,
  zh = true,
  tall = false,
}: {
  c: Colors;
  label: string;
  value: string;
  change: (text: string) => void;
  zh?: boolean;
  tall?: boolean;
}) {
  const [focused, focus] = useState(false);
  const dark = isDarkColor(c.surface0);
  const accent = ink("active", c);
  const boxHeight = tall ? 34 : 28;
  const inputHeight = boxHeight - 2;
  return (
    <View
      testID={tall ? "manage-search-box" : "timeline-search-box"}
      style={[
        WEB_TRANSITION_FAST,
        {
          width: "100%",
          flexDirection: "row",
          alignItems: "center",
          gap: 6,
          height: boxHeight,
          minWidth: 0,
          borderRadius: 6,
          borderWidth: 1,
          borderColor: focused ? accent : c.border,
          paddingLeft: 8,
          paddingRight: value ? (tall ? 4 : 1) : 8,
          backgroundColor: dark ? withAlpha(c.surface0, 0.78) : c.surface0,
        },
      ]}
    >
      <View
        style={{
          width: 14,
          height: 14,
          alignItems: "center",
          justifyContent: "center",
          flexShrink: 0,
        }}
      >
        <Icon name="Search" size={13} color={focused ? accent : c.foregroundMuted} />
      </View>
      <TextInput
        value={value}
        onChangeText={change}
        accessibilityLabel={label}
        onFocus={() => focus(true)}
        onBlur={() => focus(false)}
        placeholder={label}
        placeholderTextColor={c.foregroundMuted}
        style={[
          NO_OUTLINE_WEB,
          {
            flex: 1,
            minWidth: 0,
            height: inputHeight,
            borderWidth: 0,
            margin: 0,
            paddingTop: 0,
            paddingBottom: 0,
            paddingLeft: 0,
            paddingRight: 0,
            backgroundColor: "transparent",
            color: c.foreground,
            fontSize: 12.5,
            lineHeight: 16,
          },
        ]}
      />
      {!!value && (
        <Action
          c={c}
          variant="ghost"
          onPress={() => change("")}
          accessibilityLabel={zh ? "清除查找" : "Clear search"}
          style={{
            width: 24,
            height: 24,
            borderRadius: 4,
            padding: 0,
            alignItems: "center",
            justifyContent: "center",
            flexShrink: 0,
          }}
        >
          <Icon name="X" size={12} color={c.foregroundMuted} />
        </Action>
      )}
    </View>
  );
}

type CollapsePhase =
  | "closed"
  | "entering-measure"
  | "entering"
  | "open"
  | "leaving-prepare"
  | "leaving";

function Collapsible({
  open,
  testID,
  children,
}: {
  open: boolean;
  testID?: string;
  children: ReactNode;
}) {
  const [phase, setPhase] = useState<CollapsePhase>(() => (open ? "open" : "closed"));
  const [height, setHeight] = useState(0);
  const [measured, setMeasured] = useState(0);
  const phaseRef = useRef<CollapsePhase>(phase);
  const measuredRef = useRef(0);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const rafCancelRef = useRef<(() => void) | null>(null);
  phaseRef.current = phase;

  const clearPending = () => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (rafCancelRef.current) {
      rafCancelRef.current();
      rafCancelRef.current = null;
    }
  };

  useEffect(() => () => clearPending(), []);

  useEffect(() => {
    clearPending();
    if (prefersReducedMotion()) {
      setPhase(open ? "open" : "closed");
      return;
    }
    const prev = phaseRef.current;
    if (open) {
      if (prev === "open" || prev === "entering") return;
      if (prev === "leaving-prepare") {
        setPhase("open");
        return;
      }
      if (prev === "leaving" && measuredRef.current > 0) {
        setHeight(measuredRef.current);
        setPhase("entering");
        return;
      }
      setHeight(0);
      setPhase("entering-measure");
    } else {
      if (prev === "closed" || prev === "leaving") return;
      if (prev === "entering-measure") {
        setPhase("closed");
        return;
      }
      if (prev === "entering") {
        setHeight(0);
        setPhase("leaving");
        return;
      }
      if (measuredRef.current > 0) {
        setHeight(measuredRef.current);
        setPhase("leaving-prepare");
      } else {
        setPhase("closed");
      }
    }
  }, [open]);

  useEffect(() => {
    clearPending();
    if (phase === "entering-measure" && measuredRef.current > 0) {
      const target = measuredRef.current;
      rafCancelRef.current = scheduleAfterPaint(() => {
        rafCancelRef.current = null;
        setHeight(target);
        setPhase("entering");
      });
    } else if (phase === "entering") {
      timerRef.current = setTimeout(() => {
        timerRef.current = null;
        setPhase("open");
      }, COLLAPSE_DURATION_MS + 20);
    } else if (phase === "leaving-prepare") {
      rafCancelRef.current = scheduleAfterPaint(() => {
        rafCancelRef.current = null;
        setHeight(0);
        setPhase("leaving");
      });
    } else if (phase === "leaving") {
      timerRef.current = setTimeout(() => {
        timerRef.current = null;
        setPhase("closed");
      }, COLLAPSE_DURATION_MS + 20);
    }
    return () => clearPending();
  }, [phase, measured]);

  if (phase === "closed") return null;

  const isTransitioning = phase === "entering" || phase === "leaving";
  const isMeasuredBox = phase !== "open";
  const opacity = phase === "entering" || phase === "open" ? 1 : 0;

  return (
    <View
      testID={testID}
      style={[
        isTransitioning ? webCollapseTransition(false) : undefined,
        {
          ...(isMeasuredBox ? { height, overflow: "hidden" } : {}),
          opacity,
        },
      ]}
    >
      <View
        testID={phase === "open" && testID ? `${testID}-settled` : undefined}
        style={{ flexShrink: 0 }}
        onLayout={(e) => {
          const next = Math.ceil(e.nativeEvent.layout.height);
          if (next <= 0) return;
          measuredRef.current = next;
          if (phaseRef.current === "entering-measure" && next !== measured) {
            setMeasured(next);
          } else if (phaseRef.current === "entering" && next !== height) {
            setHeight(next);
          }
        }}
      >
        {children}
      </View>
    </View>
  );
}

function ExpandChevron({
  open,
  color,
  testID,
}: {
  open: boolean;
  color: string;
  testID?: string;
}) {
  return (
    <View
      testID={testID}
      style={[
        webChevronTransition(),
        {
          width: 16,
          height: 16,
          alignItems: "center",
          justifyContent: "center",
          transform: [{ rotate: open ? "90deg" : "0deg" }],
        },
      ]}
    >
      <Icon name="ChevronRight" size={14} color={color} />
    </View>
  );
}

export function Notice({
  c,
  tone,
  text,
  style,
}: {
  c: Colors;
  tone: string;
  text: string;
  style?: ViewStyle;
}) {
  const dark = isDarkColor(c.surface0);
  return (
    <View
      style={[
        {
          flexDirection: "row",
          alignItems: "center",
          gap: 7,
          paddingVertical: 7,
          paddingHorizontal: 10,
          borderRadius: 6,
          borderWidth: 1,
          borderColor: withAlpha(tone, dark ? 0.36 : 0.28),
          backgroundColor: withAlpha(tone, dark ? 0.09 : 0.06),
        },
        style,
      ]}
    >
      <Icon name="CircleAlert" size={14} color={tone} />
      <Text style={{ flex: 1, minWidth: 0, fontSize: 12.5, lineHeight: 18, color: tone }}>
        {text}
      </Text>
    </View>
  );
}

const kinds = {
  checkpoint: ["进展", "Update"],
  milestone: ["里程碑", "Milestone"],
  decision: ["决定", "Decision"],
  blocker: ["遇到困难", "Blocker"],
  phase_change: ["阶段变化", "Phase change"],
};

const sources = {
  manual: ["手动记录", "Manual"],
  slash: ["快捷记录", "Command"],
  turn: ["会话", "Conversation"],
  agent: ["助手", "Agent"],
  git: ["版本记录", "Git"],
  starcode: ["任务清单", "Starcode"],
  system: ["系统", "System"],
};

function entryExtras(entry: MoonProgressEntry, zh: boolean): string[] {
  const title = readableUpdate(entry, zh) || entry.title;
  return [
    entry.source === "git" && entry.title !== title ? entry.title : "",
    entry.detail,
    entry.evidence,
  ].filter((v, i, all): v is string => Boolean(v) && v !== title && all.indexOf(v) === i);
}

function EventRow({
  entry,
  c,
  f,
  zh,
  now,
  compact,
  date,
  first,
  last,
  reserveChevron,
  index,
}: Omit<Props, "item"> & {
  entry: MoonProgressEntry;
  date: boolean;
  first: boolean;
  last: boolean;
  reserveChevron: boolean;
  index: number;
}) {
  const [open, expand] = useState(false);
  const dark = isDarkColor(c.surface0);
  const t = typeScale(f);
  const accent = ink("active", c);
  const time = new Date(entry.occurredAt);
  const label = shortDate(entry.occurredAt, zh, now);
  const tone =
    entry.kind === "milestone"
      ? c.statusSuccess
      : entry.kind === "blocker"
        ? c.statusDanger
        : entry.kind === "decision"
          ? c.statusWarning
          : ink(entry.kind === "phase_change" ? "active" : "updated", c);
  const title = readableUpdate(entry, zh) || entry.title;
  const extra = entryExtras(entry, zh);
  const meta = { fontSize: t.xs, lineHeight: 16, color: c.foregroundMuted };
  const axisLine = withAlpha(c.border, dark ? 0.9 : 0.85);
  const expandable = extra.length > 0;
  const dividerColor = open
    ? withAlpha(accent, dark ? 0.34 : 0.28)
    : withAlpha(c.border, dark ? 0.48 : 0.62);

  const rowInner = (
    <View style={{ flexDirection: "row", gap: compact ? 8 : 8, alignItems: "stretch" }}>
      {!compact && (
        <Text
          testID={index === 0 ? "timeline-first-date" : undefined}
          numberOfLines={1}
          style={[
            TABULAR_NUMS,
            {
              color: c.foreground,
              fontSize: t.sm,
              lineHeight: 16,
              fontWeight: "600",
              textAlign: "left",
              width: zh ? 54 : 62,
            },
          ]}
        >
          {date ? label : ""}
        </Text>
      )}
      <View
        testID={index === 0 && compact ? "timeline-first-date" : undefined}
        style={{ width: compact ? 14 : 16, alignItems: "center" }}
      >
        {!first && (
          <View
            pointerEvents="none"
            style={{
              position: "absolute",
              top: -7,
              height: 7,
              width: 1,
              backgroundColor: axisLine,
            }}
          />
        )}
        {!last && (
          <View
            pointerEvents="none"
            style={{
              position: "absolute",
              top: 16,
              bottom: -8,
              width: 1,
              backgroundColor: axisLine,
            }}
          />
        )}
        <View
          style={{
            marginTop: 2,
            width: 12,
            height: 12,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Icon icon={EVENT_NODE_ICONS[entry.kind]} size={12} color={tone} />
        </View>
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <View
          testID={"tl-summary-" + entry.id}
          style={{ flexDirection: "row", alignItems: "center", gap: 8 }}
        >
          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 6,
                flexWrap: "wrap",
              }}
            >
              {compact && (
                <Text style={[meta, TABULAR_NUMS, { color: c.foreground, fontWeight: "600" }]}>
                  {label}
                </Text>
              )}
              <Text style={[meta, TABULAR_NUMS]}>
                {Number.isFinite(time.getTime())
                  ? time.toLocaleTimeString(zh ? "zh-CN" : "en-GB", {
                      hour: "2-digit",
                      minute: "2-digit",
                      hour12: false,
                    })
                  : ""}
              </Text>
              <Text style={[meta, { color: tone, fontWeight: "600" }]}>
                {kinds[entry.kind][zh ? 0 : 1]}
              </Text>
              {!compact && (
                <Text style={[meta, { color: withAlpha(c.foregroundMuted, 0.85) }]}>
                  {sources[entry.source][zh ? 0 : 1]}
                </Text>
              )}
            </View>
            <Text
              testID={"tl-title-" + entry.id}
              numberOfLines={expandable && !open ? 2 : undefined}
              style={{ fontSize: t.base - 0.5, color: c.foreground, lineHeight: 19 }}
            >
              {title}
            </Text>
          </View>
          {(entry.progressAfter !== undefined || reserveChevron) && (
            <View
              testID={"tl-right-" + entry.id}
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "flex-end",
                gap: 5,
                flexShrink: 0,
              }}
            >
              {entry.progressAfter !== undefined && (
                <Text
                  style={[
                    TABULAR_NUMS,
                    { fontSize: t.sm, lineHeight: 16, color: c.foreground, fontWeight: "600" },
                  ]}
                >
                  {entry.progressAfter}%
                </Text>
              )}
              {reserveChevron && (
                <View
                  style={{
                    width: 16,
                    height: 16,
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  {expandable && (
                    <ExpandChevron
                      open={open}
                      color={open ? accent : c.foregroundMuted}
                      testID={"tl-chevron-" + entry.id}
                    />
                  )}
                </View>
              )}
            </View>
          )}
        </View>
        {expandable && (
          <Collapsible open={open} testID={"tl-detail-" + entry.id}>
            <View style={{ paddingTop: 4 }}>
              <View
                style={{
                  gap: 3,
                  paddingTop: 6,
                  borderTopWidth: 1,
                  borderTopColor: withAlpha(c.border, 0.58),
                }}
              >
                {compact && <Text style={meta}>{sources[entry.source][zh ? 0 : 1]}</Text>}
                {extra.map((line, i) => (
                  <Text
                    key={i}
                    selectable
                    style={{ fontSize: t.base - 1.5, color: c.foregroundMuted, lineHeight: 18 }}
                  >
                    {line}
                  </Text>
                ))}
              </View>
            </View>
          </Collapsible>
        )}
      </View>
    </View>
  );

  const rowStyle: ViewStyle = {
    paddingLeft: compact ? 10 : 12,
    paddingRight: reserveChevron ? 6 : compact ? 10 : 12,
    paddingVertical: 7,
    borderBottomWidth: last ? 0 : 1,
    borderBottomColor: dividerColor,
  };

  if (expandable) {
    return (
      <Action
        c={c}
        variant="flat"
        selected={open}
        testID={"event-" + entry.id}
        accessibilityState={{ expanded: open }}
        onPress={() => expand(!open)}
        style={rowStyle}
      >
        {rowInner}
      </Action>
    );
  }

  return (
    <View testID={"tl-static-" + entry.id} style={rowStyle}>
      {rowInner}
    </View>
  );
}

function Timeline({ item, c, f, zh, now, compact }: Props) {
  const [filter, search] = useState("");
  const [limit, show] = useState(50);
  const t = typeScale(f);
  const dark = isDarkColor(c.surface0);
  const accent = ink("active", c);
  const needle = filter.trim().toLowerCase();
  const entries = needle
    ? item.entries.filter((e) =>
        [
          e.title,
          readableUpdate(e, zh),
          e.detail,
          e.evidence,
          kinds[e.kind][zh ? 0 : 1],
          shortDate(e.occurredAt, zh, now),
        ].some((v) => v?.toLowerCase().includes(needle)),
      )
    : item.entries;
  const visibleEntries = entries.slice(0, limit);
  const anyExpandable = visibleEntries.some((entry) => entryExtras(entry, zh).length > 0);

  return (
    <View
      testID={"history-" + item.project.id}
      style={{
        flexGrow: 1,
        minWidth: 0,
        backgroundColor: dark ? withAlpha(c.surface1, 0.56) : c.surface1,
        borderWidth: 1,
        borderColor: c.border,
        borderRadius: 6,
        overflow: "hidden",
      }}
    >
      <View
        testID="timeline-header"
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 10,
          height: PANEL_HEADER_HEIGHT,
          paddingLeft: compact ? 10 : 12,
          paddingRight: 6,
          paddingVertical: 0,
          borderBottomWidth: 1,
          borderBottomColor: withAlpha(c.border, 0.72),
          backgroundColor: withAlpha(accent, dark ? 0.045 : 0.025),
        }}
      >
        <View
          testID="timeline-heading"
          style={{ flexDirection: "row", alignItems: "center", gap: 6, flexShrink: 0 }}
        >
          <Text
            testID="timeline-title"
            style={{ fontSize: t.base - 0.5, lineHeight: 18, fontWeight: "600", color: c.foreground }}
          >
            {zh ? "时间线" : "Timeline"}
          </Text>
          <Text style={[TABULAR_NUMS, { fontSize: t.sm, lineHeight: 18, color: c.foregroundMuted }]}>
            {entries.length}
          </Text>
        </View>
        <View style={{ flex: 1, minWidth: 8 }} />
        {!!item.entries.length && (
          <View
            testID="timeline-search-wrap"
            style={{ width: compact ? 156 : 210, maxWidth: "65%", flexShrink: 1, minWidth: 0 }}
          >
            <Search
              c={c}
              zh={zh}
              label={zh ? "查找记录" : "Search updates"}
              value={filter}
              change={(text) => {
                search(text);
                show(50);
              }}
            />
          </View>
        )}
      </View>
      {!entries.length && (
        <View
          style={{
            paddingVertical: 20,
            paddingHorizontal: 12,
            alignItems: "center",
          }}
        >
          <Text style={{ fontSize: t.base - 1, color: c.foregroundMuted, lineHeight: 19 }}>
            {needle
              ? zh
                ? "没有匹配的记录"
                : "No matching updates"
              : zh
                ? "还没有进展记录"
                : "No updates yet"}
          </Text>
        </View>
      )}
      {!!visibleEntries.length && (
        <View>
          {visibleEntries.map((entry, i) => (
            <EventRow
              key={entry.id}
              {...{ entry, c, f, zh, now, compact }}
              index={i}
              reserveChevron={anyExpandable}
              date={
                !i ||
                new Date(visibleEntries[i - 1]!.occurredAt).toDateString() !==
                  new Date(entry.occurredAt).toDateString()
              }
              first={i === 0}
              last={i === visibleEntries.length - 1}
            />
          ))}
        </View>
      )}
      {limit < entries.length && (
        <Action
          c={c}
          variant="flat"
          onPress={() => show(limit + 50)}
          style={{
            alignItems: "center",
            paddingVertical: 8,
            paddingHorizontal: 12,
            borderTopWidth: 1,
            borderTopColor: withAlpha(c.border, 0.7),
          }}
        >
          <Text style={{ fontSize: t.sm + 0.5, color: accent, fontWeight: "500" }}>
            {zh ? "查看更早记录" : "Show earlier updates"}
          </Text>
        </Action>
      )}
    </View>
  );
}

function Steps({ item, c, f, zh, compact, side }: Props & { side: boolean }) {
  const [open, expand] = useState(false);
  const t = typeScale(f);
  const dark = isDarkColor(c.surface0);
  const accent = ink("active", c);
  const padX = compact ? 10 : 12;
  const allDone = item.steps.length > 0 && item.done === item.steps.length;
  const ratioColor = allDone ? c.statusSuccess : accent;

  const heading = (
    <View
      testID="steps-heading"
      style={{ flex: 1, flexDirection: "row", gap: 6, alignItems: "center" }}
    >
      <Text
        style={{ fontSize: t.base - 0.5, lineHeight: 18, fontWeight: "600", color: c.foreground }}
      >
        {item.distribution ? (zh ? "分发准备" : "Distribution") : zh ? "项目计划" : "Plan"}
      </Text>
      <Text
        style={[
          TABULAR_NUMS,
          { fontSize: t.sm, lineHeight: 18, fontWeight: "600", color: ratioColor },
        ]}
      >
        {item.done} / {item.steps.length}
      </Text>
      <View style={{ flex: 1 }} />
      {!side && (
        <ExpandChevron
          open={open}
          color={open ? accent : c.foregroundMuted}
          testID="steps-chevron"
        />
      )}
    </View>
  );

  const stepsBody = (
    <View
      style={{
        paddingHorizontal: padX,
        paddingVertical: 10,
        gap: 9,
        ...(!side ? { borderTopWidth: 1, borderTopColor: withAlpha(c.border, 0.65) } : {}),
      }}
    >
      {item.steps.map((step) => {
        const done = step.status === "done";
        const active = step.status === "in_progress";
        return (
          <View key={step.id} style={{ flexDirection: "row", gap: 8, alignItems: "flex-start" }}>
            <View style={{ paddingTop: 2 }}>
              <Icon
                name={done ? "CircleCheck" : active ? "CircleDot" : "Circle"}
                size={14}
                color={
                  done
                    ? c.statusSuccess
                    : active
                      ? accent
                      : withAlpha(c.foregroundMuted, 0.62)
                }
              />
            </View>
            <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
              <Text
                style={{
                  color: done ? c.foregroundMuted : c.foreground,
                  fontWeight: active ? "600" : "400",
                  fontSize: t.base - 1,
                  lineHeight: 18,
                }}
              >
                {readableStep(step.title, zh)}
              </Text>
              <Text
                style={[
                  TABULAR_NUMS,
                  { color: active ? accent : c.foregroundMuted, fontSize: t.xs, lineHeight: 15 },
                ]}
              >
                {done
                  ? zh
                    ? "已完成"
                    : "Done"
                  : active
                    ? zh
                      ? "进行中"
                      : "Underway"
                    : zh
                      ? "待开始"
                      : "Planned"}
                {!done && step.targetDate ? "  ·  " + step.targetDate : ""}
              </Text>
            </View>
          </View>
        );
      })}
    </View>
  );

  return (
    <View
      testID="steps-panel"
      style={{
        backgroundColor: dark ? withAlpha(c.surface1, 0.72) : c.surface1,
        borderWidth: 1,
        borderColor: c.border,
        borderRadius: 6,
        overflow: "hidden",
      }}
    >
      {side ? (
        <View
          testID="steps-header"
          style={{
            height: PANEL_HEADER_HEIGHT,
            flexDirection: "row",
            alignItems: "center",
            paddingHorizontal: padX,
            paddingVertical: 0,
            borderBottomWidth: 1,
            borderBottomColor: withAlpha(c.border, 0.72),
            backgroundColor: withAlpha(accent, dark ? 0.045 : 0.025),
          }}
        >
          {heading}
        </View>
      ) : (
        <Action
          c={c}
          variant="flat"
          testID="steps-toggle"
          accessibilityState={{ expanded: open }}
          onPress={() => expand(!open)}
          style={{
            height: PANEL_HEADER_HEIGHT,
            flexDirection: "row",
            alignItems: "center",
            paddingHorizontal: padX,
            paddingVertical: 0,
            backgroundColor: withAlpha(accent, dark ? 0.04 : 0.02),
          }}
        >
          {heading}
        </Action>
      )}
      {side ? stepsBody : <Collapsible open={open} testID="steps-collapsible">{stepsBody}</Collapsible>}
    </View>
  );
}

export function ProjectReadout(props: Props & { side?: boolean }) {
  const { item, compact, c, f, zh, side = false } = props;
  const { project, percent, status, next } = item;
  const dark = isDarkColor(c.surface0);
  const t = typeScale(f);
  const tone = ink(status, c);
  const accent = ink("active", c);
  const phaseMeta = MOON_PHASE_META[item.phase];
  const phaseLabel = zh ? phaseMeta.zhShort : phaseMeta.enShort;
  const showStatus = status !== "active";
  const statusColor =
    status === "blocked" || status === "done" || status === "updated" ? tone : c.foregroundMuted;
  const heroEmblemSize = compact ? 44 : 52;

  return (
    <View style={{ gap: compact ? 12 : 14 }}>
      <View
        testID="hero-header"
        style={{
          gap: compact ? 8 : 9,
          paddingBottom: compact ? 10 : 12,
          borderBottomWidth: 1,
          borderBottomColor: c.border,
        }}
      >
        <View style={{ flexDirection: "row", gap: compact ? 10 : 12, alignItems: "center" }}>
          <View
            testID="hero-phase-emblem"
            accessibilityLabel={phaseLabel}
            style={{
              width: heroEmblemSize,
              height: heroEmblemSize,
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0,
            }}
          >
            <Icon icon={PHASE_DIAL_ICONS[item.phase]} size={heroEmblemSize} color={tone} />
          </View>
          <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
            <Text
              testID="hero-title"
              numberOfLines={2}
              style={{
                fontSize: compact ? t.lg + 1 : t.xl,
                lineHeight: compact ? 22 : 25,
                fontWeight: "700",
                color: c.foreground,
                letterSpacing: -0.2,
              }}
            >
              {project.name}
            </Text>
            {(showStatus || Boolean(project.targetDate)) && (
              <View
                testID="hero-meta"
                style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 }}
              >
                {showStatus && (
                  <Text style={{ fontSize: t.sm, fontWeight: "500", color: statusColor }}>
                    {groups[status][zh ? 0 : 1]}
                  </Text>
                )}
                {project.targetDate && (
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                    <Icon name="Calendar" size={11} color={c.foregroundMuted} />
                    <Text style={[TABULAR_NUMS, { fontSize: t.sm, color: c.foregroundMuted }]}>
                      {zh ? "目标 " : "Target "}
                      {project.targetDate}
                    </Text>
                  </View>
                )}
              </View>
            )}
          </View>
          {percent !== null && (
            <Text
              style={[
                TABULAR_NUMS,
                {
                  fontSize: compact ? 20 : 24,
                  fontWeight: "600",
                  color: tone,
                  letterSpacing: -0.3,
                },
              ]}
            >
              {percent}
              <Text style={{ fontSize: compact ? 12 : 14, fontWeight: "500", opacity: 0.78 }}>
                %
              </Text>
            </Text>
          )}
        </View>
        {percent !== null && (
          <View
            accessibilityRole="progressbar"
            accessibilityValue={{ min: 0, max: 100, now: percent }}
            style={{
              height: 4,
              borderRadius: 2,
              backgroundColor: withAlpha(tone, dark ? 0.16 : 0.14),
              overflow: "hidden",
              position: "relative",
            }}
          >
            <View
              style={{
                height: 4,
                borderRadius: 2,
                width: `${percent}%`,
                backgroundColor: tone,
              }}
            />
            {[25, 50, 75].map((mark) => (
              <View
                key={mark}
                pointerEvents="none"
                style={{
                  position: "absolute",
                  top: 0,
                  bottom: 0,
                  left: `${mark}%`,
                  width: 1,
                  backgroundColor: withAlpha(c.surface0, 0.72),
                }}
              />
            ))}
          </View>
        )}
        {!!project.summary && (
          <Text
            style={{
              fontSize: t.base - 0.5,
              lineHeight: 19,
              color: c.foregroundMuted,
              maxWidth: 780,
            }}
          >
            {readableStep(project.summary, zh)}
          </Text>
        )}
        {!side && next && (
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 6,
            }}
          >
            <Icon
              name={next.status === "in_progress" ? "CircleDot" : "Circle"}
              size={13}
              color={next.status === "in_progress" ? accent : c.foregroundMuted}
            />
            <Text style={{ flex: 1, minWidth: 0, fontSize: t.sm + 0.5, lineHeight: 18, color: c.foreground }}>
              <Text style={{ color: next.status === "in_progress" ? accent : c.foregroundMuted, fontWeight: "600" }}>
                {next.status === "in_progress" ? (zh ? "进行中  " : "Underway  ") : zh ? "下一步  " : "Next  "}
              </Text>
              {readableStep(next.title, zh)}
            </Text>
          </View>
        )}
      </View>
      <View
        style={{
          flexDirection: side ? "row-reverse" : "column",
          gap: side ? 16 : 12,
          alignItems: side ? "flex-start" : "stretch",
        }}
      >
        {!!item.steps.length && (
          <View style={side && { width: "29%", minWidth: 236, maxWidth: 296 }}>
            <Steps {...props} side={side} />
          </View>
        )}
        <View style={side && { flex: 1, minWidth: 0 }}>
          <Timeline {...props} />
        </View>
      </View>
    </View>
  );
}
