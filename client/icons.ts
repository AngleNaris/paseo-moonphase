import type { PluginSvgIcon } from "@getpaseo/plugin/client";
import type { MoonPhase } from "../shared/moonphase";

/**
 * Glyph-grade geometric Moonphase observatory emblem ("月相仪 · Moonphase").
 * Kept to simple primitives for crisp rendering across 14px-24px slots.
 */
export const MOONPHASE_SVG_ICON: PluginSvgIcon = {
  svg: [
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none">',
    '<circle cx="12" cy="12" r="9.25" stroke="currentColor" stroke-width="1.6"/>',
    '<path d="M12 2.75A9.25 9.25 0 0 1 12 21.25A6.2 9.25 0 0 0 12 2.75Z" fill="currentColor"/>',
    '<path d="M12 1V3.2M12 20.8V23M1 12H3.2M20.8 12H23" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/>',
    "</svg>",
  ].join(""),
};

/**
 * Six crisp lunar phase glyphs (<= 3 primitives each, currentColor).
 */
export const PHASE_SVG_ICONS: Readonly<Record<MoonPhase, PluginSvgIcon>> = {
  new_moon: {
    svg: [
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none">',
      '<circle cx="12" cy="12" r="8.5" stroke="currentColor" stroke-width="1.75"/>',
      '<circle cx="12" cy="12" r="1.5" fill="currentColor" opacity="0.55"/>',
      "</svg>",
    ].join(""),
  },
  waxing_crescent: {
    svg: [
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none">',
      '<circle cx="12" cy="12" r="8.5" stroke="currentColor" stroke-width="1.6" opacity="0.45"/>',
      '<path d="M12 3.5A8.5 8.5 0 0 1 12 20.5A4.8 8.5 0 0 0 12 3.5Z" fill="currentColor"/>',
      "</svg>",
    ].join(""),
  },
  first_quarter: {
    svg: [
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none">',
      '<circle cx="12" cy="12" r="8.5" stroke="currentColor" stroke-width="1.6" opacity="0.55"/>',
      '<path d="M12 3.5A8.5 8.5 0 0 1 12 20.5Z" fill="currentColor"/>',
      "</svg>",
    ].join(""),
  },
  waxing_gibbous: {
    svg: [
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none">',
      '<circle cx="12" cy="12" r="8.5" stroke="currentColor" stroke-width="1.6" opacity="0.55"/>',
      '<path d="M12 3.5A8.5 8.5 0 1 1 12 20.5A4.5 8.5 0 0 1 12 3.5Z" fill="currentColor"/>',
      "</svg>",
    ].join(""),
  },
  full_moon: {
    svg: [
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none">',
      '<circle cx="12" cy="12" r="8.5" fill="currentColor"/>',
      "</svg>",
    ].join(""),
  },
  waning: {
    svg: [
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none">',
      '<circle cx="12" cy="12" r="8.5" stroke="currentColor" stroke-width="1.6" stroke-dasharray="3 2.5" opacity="0.7"/>',
      '<path d="M9.5 9V15M14.5 9V15" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>',
      "</svg>",
    ].join(""),
  },
};
