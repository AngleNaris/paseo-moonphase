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

export function prefersReducedMotion(): boolean {
  if (Platform.OS !== "web") return true;
  try {
    const matchMedia = (globalThis as { matchMedia?: (query: string) => { matches: boolean } })
      .matchMedia;
    return Boolean(matchMedia?.("(prefers-reduced-motion: reduce)")?.matches);
  } catch {
    return false;
  }
}

export function webCollapseTransition(reducedMotion = prefersReducedMotion()): ViewStyle | undefined {
  if (Platform.OS !== "web" || reducedMotion) return undefined;
  return {
    transitionProperty: "height, opacity",
    transitionDuration: `${COLLAPSE_DURATION_MS}ms`,
    transitionTimingFunction: COLLAPSE_EASING,
  } as unknown as ViewStyle;
}

export function webChevronTransition(reducedMotion = prefersReducedMotion()): ViewStyle | undefined {
  if (Platform.OS !== "web" || reducedMotion) return undefined;
  return {
    transitionProperty: "transform, color",
    transitionDuration: `${COLLAPSE_DURATION_MS}ms`,
    transitionTimingFunction: COLLAPSE_EASING,
  } as unknown as ViewStyle;
}

export function scheduleAfterPaint(fn: () => void): () => void {
  if (Platform.OS === "web") {
    const raf = (
      globalThis as {
        requestAnimationFrame?: (cb: () => void) => number;
        cancelAnimationFrame?: (id: number) => void;
      }
    ).requestAnimationFrame;
    const caf = (
      globalThis as {
        cancelAnimationFrame?: (id: number) => void;
      }
    ).cancelAnimationFrame;
    if (typeof raf === "function") {
      let id2 = 0;
      const id1 = raf(() => {
        id2 = raf(fn);
      });
      return () => {
        caf?.(id1);
        if (id2) caf?.(id2);
      };
    }
  }
  const timer = setTimeout(fn, 16);
  return () => clearTimeout(timer);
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
