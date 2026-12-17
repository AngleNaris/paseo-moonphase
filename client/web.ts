import { Platform, type ViewStyle } from "react-native";

export const NO_OUTLINE_WEB: ViewStyle | undefined =
  Platform.OS === "web"
    ? ({ outlineStyle: "none", outlineWidth: 0, boxShadow: "none" } as unknown as ViewStyle)
    : undefined;

export const WEB_CURSOR_POINTER: ViewStyle | undefined =
  Platform.OS === "web" ? ({ cursor: "pointer" } as unknown as ViewStyle) : undefined;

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

interface MinimalDomDocument {
  createElement(tag: string): {
    href: string;
    download: string;
    style: { display: string };
    click(): void;
    remove(): void;
  };
  body?: { appendChild(node: unknown): void };
}

interface MinimalDomGlobal {
  document?: MinimalDomDocument;
  URL?: {
    createObjectURL(blob: unknown): string;
    revokeObjectURL(url: string): void;
  };
  Blob?: new (parts: string[], opts?: { type?: string }) => unknown;
}

export function downloadWebTextFile(
  filename: string,
  content: string,
  mimeType = "text/plain;charset=utf-8",
): boolean {
  if (Platform.OS !== "web") return false;
  const g = globalThis as unknown as MinimalDomGlobal;
  if (!g.document || !g.URL || !g.Blob || !g.document.body) return false;
  try {
    const blob = new g.Blob([content], { type: mimeType });
    const url = g.URL.createObjectURL(blob);
    const link = g.document.createElement("a");
    link.href = url;
    link.download = filename;
    link.style.display = "none";
    g.document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => g.URL?.revokeObjectURL(url), 1000);
    return true;
  } catch {
    return false;
  }
}
