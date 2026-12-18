import { useSyncExternalStore } from "react";
import { Platform, type TextStyle, type ViewStyle } from "react-native";

export const NO_OUTLINE_WEB: ViewStyle | undefined =
  Platform.OS === "web"
    ? ({ outlineStyle: "none", outlineWidth: 0, boxShadow: "none" } as unknown as ViewStyle)
    : undefined;

export const WEB_CURSOR_POINTER: ViewStyle | undefined =
  Platform.OS === "web" ? ({ cursor: "pointer" } as unknown as ViewStyle) : undefined;

export const COLLAPSE_DURATION_MS = 200;
export const COLLAPSE_EASING = "cubic-bezier(0.4, 0, 0.2, 1)";

export const WEB_TRANSITION_FAST: ViewStyle | undefined =
  Platform.OS === "web"
    ? ({
        transitionProperty: "background-color, border-color, opacity, color",
        transitionDuration: "140ms",
        transitionTimingFunction: "ease",
      } as unknown as ViewStyle)
    : undefined;

type MotionQuery = {
  matches: boolean;
  addEventListener?(type: "change", notify: () => void): void;
  removeEventListener?(type: "change", notify: () => void): void;
};

const web = globalThis as {
  matchMedia?(query: string): MotionQuery;
  CSS?: { supports(property: string, value: string): boolean };
};
const motionQuery = Platform.OS === "web"
  ? web.matchMedia?.("(prefers-reduced-motion: reduce)")
  : undefined;

function subscribeMotion(notify: () => void) {
  motionQuery?.addEventListener?.("change", notify);
  return () => motionQuery?.removeEventListener?.("change", notify);
}

function reducedMotion() {
  return Platform.OS !== "web" || Boolean(motionQuery?.matches);
}

export function useReducedMotion() {
  return useSyncExternalStore(subscribeMotion, reducedMotion, reducedMotion);
}

function transition(property: string, reduce: boolean) {
  return {
    transitionProperty: reduce ? "none" : property,
    transitionDuration: reduce ? "0ms" : `${COLLAPSE_DURATION_MS}ms`,
    transitionTimingFunction: COLLAPSE_EASING,
  };
}

export function webCollapseStyle(open: boolean, reduce: boolean): ViewStyle | undefined {
  if (Platform.OS !== "web") return undefined;
  return {
    display: "grid",
    gridTemplateRows: open ? "1fr" : "0fr",
    gridTemplateColumns: "minmax(0, 1fr)",
    opacity: open ? 1 : 0,
    visibility: open ? "visible" : "hidden",
    ...transition("grid-template-rows, opacity, visibility", reduce),
  } as unknown as ViewStyle;
}

export function webChevronTransition(reduce: boolean): ViewStyle | undefined {
  if (Platform.OS !== "web") return undefined;
  return transition("transform, color", reduce) as unknown as ViewStyle;
}

// An immediate line clamp would shrink the row before its details start closing.
export function webTitleStyle(open: boolean, reduce: boolean, lineHeight: number): TextStyle | undefined {
  const collapsed = `calc-size(auto, min(size, ${2 * lineHeight}px))`;
  if (Platform.OS !== "web" || !web.CSS?.supports("height", collapsed)) return undefined;
  return {
    display: "-webkit-box",
    WebkitBoxOrient: "vertical",
    WebkitLineClamp: open ? "none" : "2",
    height: open ? "calc-size(auto, size)" : collapsed,
    overflow: "hidden",
    // Apply the ellipsis only after the last line has slid out of view.
    ...transition("height, -webkit-line-clamp", reduce),
    transitionBehavior: "allow-discrete",
    transitionDuration: reduce ? "0ms" : `${COLLAPSE_DURATION_MS}ms, 0ms`,
    transitionDelay: open || reduce ? "0ms" : `0ms, ${COLLAPSE_DURATION_MS}ms`,
  } as unknown as TextStyle;
}

export const TABULAR_NUMS: TextStyle =
  Platform.OS === "web"
    ? ({ fontVariant: ["tabular-nums"], fontVariantNumeric: "tabular-nums" } as unknown as TextStyle)
    : { fontVariant: ["tabular-nums"] };

export function webScrollbarStyle(thumbColor: string): ViewStyle | undefined {
  if (Platform.OS !== "web") return undefined;
  return {
    scrollbarWidth: "thin",
    scrollbarColor: `${thumbColor} transparent`,
  } as unknown as ViewStyle;
}

function parseHexRgb(color: string): [number, number, number] | null {
  const hex = color.trim().replace(/^#/, "");
  if (/^[0-9a-f]{3}$/i.test(hex)) {
    return [
      parseInt(hex[0]! + hex[0]!, 16),
      parseInt(hex[1]! + hex[1]!, 16),
      parseInt(hex[2]! + hex[2]!, 16),
    ];
  }
  if (/^[0-9a-f]{6}$/i.test(hex) || /^[0-9a-f]{8}$/i.test(hex)) {
    return [
      parseInt(hex.slice(0, 2), 16),
      parseInt(hex.slice(2, 4), 16),
      parseInt(hex.slice(4, 6), 16),
    ];
  }
  return null;
}

function parseRgbString(color: string): [number, number, number] | null {
  const m = /^rgba?\(\s*(\d{1,3})[\s,]+(\d{1,3})[\s,]+(\d{1,3})/i.exec(color.trim());
  if (!m) return null;
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

export function isDarkColor(color: string, fallback = true): boolean {
  const rgb = parseHexRgb(color) ?? parseRgbString(color);
  if (!rgb) return fallback;
  const [r, g, b] = rgb;
  const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  return lum < 0.5;
}

export function withAlpha(color: string, alpha: number): string {
  const clamped = Math.max(0, Math.min(1, alpha));
  const rgb = parseHexRgb(color) ?? parseRgbString(color);
  if (!rgb) return color;
  return `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${clamped.toFixed(3)})`;
}
