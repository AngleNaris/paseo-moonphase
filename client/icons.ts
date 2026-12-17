import type { PluginSvgIcon } from "@getpaseo/plugin/client";
import type { MoonEntryKind, MoonPhase } from "../shared/moonphase";

/**
 * Glyph-grade geometric Moonphase observatory emblem ("月相仪 · Moonphase")
 * framed inside a crisp square border for consistent sidebar and header weight.
 */
export const MOONPHASE_SVG_ICON: PluginSvgIcon = {
  svg: [
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none">',
    '<rect x="2.25" y="2.25" width="19.5" height="19.5" stroke="currentColor" stroke-width="1.5"/>',
    '<circle cx="12" cy="12" r="5.8" stroke="currentColor" stroke-width="1.35" opacity="0.62"/>',
    '<path d="M12 6.2A5.8 5.8 0 0 1 12 17.8A3.6 5.8 0 0 0 12 6.2Z" fill="currentColor"/>',
    "</svg>",
  ].join(""),
};

/**
 * Quiet nocturnal astrolabe emblem used on empty states (non-compact hero slot).
 * Pure geometric primitives so circular orbit stays crisp even under square host themes.
 */
export const MOONPHASE_ORBIT_EMBLEM: PluginSvgIcon = {
  svg: [
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" fill="none">',
    '<circle cx="32" cy="32" r="28" stroke="currentColor" stroke-width="1" stroke-dasharray="2.5 4.5" opacity="0.38"/>',
    '<circle cx="32" cy="32" r="19" stroke="currentColor" stroke-width="1.25" opacity="0.58"/>',
    '<path d="M32 13A19 19 0 0 1 32 51A12.4 19 0 0 0 32 13Z" fill="currentColor"/>',
    '<path d="M32 2V7M32 57V62M2 32H7M57 32H62" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" opacity="0.45"/>',
    '<path d="M49 14L50.1 16.9L53 18L50.1 19.1L49 22L47.9 19.1L45 18L47.9 16.9Z" fill="currentColor" opacity="0.72"/>',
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
      '<circle cx="12" cy="12" r="8.5" stroke="currentColor" stroke-width="1.65"/>',
      '<circle cx="12" cy="12" r="1.6" fill="currentColor" opacity="0.55"/>',
      "</svg>",
    ].join(""),
  },
  waxing_crescent: {
    svg: [
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none">',
      '<circle cx="12" cy="12" r="8.5" stroke="currentColor" stroke-width="1.5" opacity="0.42"/>',
      '<path d="M12 3.5A8.5 8.5 0 0 1 12 20.5A4.8 8.5 0 0 0 12 3.5Z" fill="currentColor"/>',
      "</svg>",
    ].join(""),
  },
  first_quarter: {
    svg: [
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none">',
      '<circle cx="12" cy="12" r="8.5" stroke="currentColor" stroke-width="1.5" opacity="0.5"/>',
      '<path d="M12 3.5A8.5 8.5 0 0 1 12 20.5Z" fill="currentColor"/>',
      "</svg>",
    ].join(""),
  },
  waxing_gibbous: {
    svg: [
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none">',
      '<circle cx="12" cy="12" r="8.5" stroke="currentColor" stroke-width="1.5" opacity="0.5"/>',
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
      '<circle cx="12" cy="12" r="8.5" stroke="currentColor" stroke-width="1.5" stroke-dasharray="3 2.5" opacity="0.68"/>',
      '<path d="M9.5 9V15M14.5 9V15" stroke="currentColor" stroke-width="1.65" stroke-linecap="round"/>',
      "</svg>",
    ].join(""),
  },
};

function buildPhaseDialSvg(core: string): PluginSvgIcon {
  return {
    svg: [
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 56 56" fill="none">',
      '<path d="M28 2.5L53.5 28L28 53.5L2.5 28Z" fill="currentColor" fill-opacity="0.06" stroke="currentColor" stroke-width="1.25" stroke-opacity="0.58"/>',
      '<path d="M28 6.8L49.2 28L28 49.2L6.8 28Z" stroke="currentColor" stroke-width="0.9" stroke-opacity="0.24"/>',
      core,
      "</svg>",
    ].join(""),
  };
}

/**
 * Hero diamond-framed lunar phase medallions (56x56, <= 4 primitives).
 * Preserves sharp celestial diamond framing and circular moon silhouette across themes.
 */
export const PHASE_DIAL_ICONS: Readonly<Record<MoonPhase, PluginSvgIcon>> = {
  new_moon: buildPhaseDialSvg(
    '<circle cx="28" cy="28" r="11.5" stroke="currentColor" stroke-width="1.75"/><circle cx="28" cy="28" r="2.2" fill="currentColor" opacity="0.58"/>',
  ),
  waxing_crescent: buildPhaseDialSvg(
    '<circle cx="28" cy="28" r="11.5" stroke="currentColor" stroke-width="1.45" opacity="0.4"/><path d="M28 16.5A11.5 11.5 0 0 1 28 39.5A6.6 11.5 0 0 0 28 16.5Z" fill="currentColor"/>',
  ),
  first_quarter: buildPhaseDialSvg(
    '<circle cx="28" cy="28" r="11.5" stroke="currentColor" stroke-width="1.45" opacity="0.48"/><path d="M28 16.5A11.5 11.5 0 0 1 28 39.5Z" fill="currentColor"/>',
  ),
  waxing_gibbous: buildPhaseDialSvg(
    '<circle cx="28" cy="28" r="11.5" stroke="currentColor" stroke-width="1.45" opacity="0.48"/><path d="M28 16.5A11.5 11.5 0 1 1 28 39.5A6.1 11.5 0 0 1 28 16.5Z" fill="currentColor"/>',
  ),
  full_moon: buildPhaseDialSvg(
    '<circle cx="28" cy="28" r="11.5" fill="currentColor"/>',
  ),
  waning: buildPhaseDialSvg(
    '<circle cx="28" cy="28" r="11.5" stroke="currentColor" stroke-width="1.45" stroke-dasharray="3.6 2.8" opacity="0.68"/><path d="M24.6 23.6V32.4M31.4 23.6V32.4" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
  ),
};

/**
 * Celestial SVG timeline node markers (16x16, 1-2 primitives each).
 * Communicates entry kind by shape as well as tone and resists square-corner CSS overrides.
 */
export const EVENT_NODE_ICONS: Readonly<Record<MoonEntryKind, PluginSvgIcon>> = {
  milestone: {
    svg: [
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" fill="none">',
      '<path d="M8 1.5L9.7 6.3L14.5 8L9.7 9.7L8 14.5L6.3 9.7L1.5 8L6.3 6.3Z" fill="currentColor"/>',
      "</svg>",
    ].join(""),
  },
  phase_change: {
    svg: [
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" fill="none">',
      '<circle cx="8" cy="8" r="5.5" stroke="currentColor" stroke-width="1.4" opacity="0.72"/>',
      '<circle cx="8" cy="8" r="2.4" fill="currentColor"/>',
      "</svg>",
    ].join(""),
  },
  decision: {
    svg: [
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" fill="none">',
      '<path d="M8 2.2L13.8 8L8 13.8L2.2 8Z" stroke="currentColor" stroke-width="1.6"/>',
      '<circle cx="8" cy="8" r="1.6" fill="currentColor"/>',
      "</svg>",
    ].join(""),
  },
  blocker: {
    svg: [
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" fill="none">',
      '<circle cx="8" cy="8" r="5.6" stroke="currentColor" stroke-width="1.6"/>',
      '<circle cx="8" cy="8" r="2.2" fill="currentColor"/>',
      "</svg>",
    ].join(""),
  },
  checkpoint: {
    svg: [
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" fill="none">',
      '<circle cx="8" cy="8" r="5.2" fill="currentColor" opacity="0.18"/>',
      '<circle cx="8" cy="8" r="3" fill="currentColor"/>',
      "</svg>",
    ].join(""),
  },
};

/**
 * Glyph-grade sort direction icons (16x16, 2 primitives each, currentColor).
 */
export const SORT_DESC_ICON: PluginSvgIcon = {
  svg: [
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" fill="none">',
    '<path d="M2.5 4.2H11.5M2.5 8H8.8M2.5 11.8H6.2" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>',
    '<path d="M12.2 6.8V12.4M10.1 10.4L12.2 12.6L14.3 10.4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>',
    "</svg>",
  ].join(""),
};

export const SORT_ASC_ICON: PluginSvgIcon = {
  svg: [
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" fill="none">',
    '<path d="M2.5 4.2H6.2M2.5 8H8.8M2.5 11.8H11.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>',
    '<path d="M12.2 12.4V6.8M10.1 8.8L12.2 6.6L14.3 8.8" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>',
    "</svg>",
  ].join(""),
};
