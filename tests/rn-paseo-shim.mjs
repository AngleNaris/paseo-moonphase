export const RN_SHIM_SOURCE = `
import React from "react";

const UNITLESS = new Set([
  "flex", "flexGrow", "flexShrink", "fontWeight", "opacity", "zIndex", "lineHeight",
]);

function flattenStyle(input) {
  if (!input) return {};
  if (Array.isArray(input)) {
    return Object.assign({}, ...input.map(flattenStyle));
  }
  return typeof input === "object" ? input : {};
}

function toCssStyle(raw, defaults = {}) {
  const s = flattenStyle(raw);
  const out = { ...defaults };
  for (const [k, v] of Object.entries(s)) {
    if (v === undefined || v === null) continue;
    if (k === "paddingHorizontal") {
      out.paddingLeft = typeof v === "number" ? v + "px" : v;
      out.paddingRight = typeof v === "number" ? v + "px" : v;
    } else if (k === "paddingVertical") {
      out.paddingTop = typeof v === "number" ? v + "px" : v;
      out.paddingBottom = typeof v === "number" ? v + "px" : v;
    } else if (k === "marginHorizontal") {
      out.marginLeft = typeof v === "number" ? v + "px" : v;
      out.marginRight = typeof v === "number" ? v + "px" : v;
    } else if (k === "marginVertical") {
      out.marginTop = typeof v === "number" ? v + "px" : v;
      out.marginBottom = typeof v === "number" ? v + "px" : v;
    } else if (k === "textAlignVertical") {
      // handled by textarea layout
    } else if (k === "lineHeight" && typeof v === "number") {
      out.lineHeight = v + "px";
    } else if (k === "fontWeight") {
      out.fontWeight = String(v);
    } else if (k === "transform" && Array.isArray(v)) {
      out.transform = v
        .map((entry) =>
          Object.entries(entry)
            .map(([fn, val]) => fn + "(" + (typeof val === "number" && !fn.startsWith("scale") ? val + "px" : val) + ")")
            .join(" "),
        )
        .join(" ");
    } else if (typeof v === "number" && !UNITLESS.has(k)) {
      out[k] = v + "px";
    } else {
      out[k] = v;
    }
  }
  if (s.borderWidth !== undefined && out.borderStyle === undefined) {
    out.borderStyle = "solid";
  }
  if (s.borderTopWidth !== undefined && out.borderTopStyle === undefined) {
    out.borderTopStyle = "solid";
  }
  if (s.borderBottomWidth !== undefined && out.borderBottomStyle === undefined) {
    out.borderBottomStyle = "solid";
  }
  if (s.borderLeftWidth !== undefined && out.borderLeftStyle === undefined) {
    out.borderLeftStyle = "solid";
  }
  if (s.borderRightWidth !== undefined && out.borderRightStyle === undefined) {
    out.borderRightStyle = "solid";
  }
  return out;
}

export const Platform = { OS: "web" };
export const StyleSheet = { create: (obj) => obj };

export const View = React.forwardRef(function View(
  { style, testID, onLayout, pointerEvents, role, accessibilityRole, accessibilityLabel, accessibilityValue, onPointerEnter, onPointerLeave, children, ...rest },
  ref,
) {
  const css = toCssStyle(style, {
    display: "flex",
    flexDirection: "column",
    boxSizing: "border-box",
    position: "relative",
    minHeight: 0,
  });
  if (pointerEvents) css.pointerEvents = pointerEvents;
  const el = React.useRef(null);
  const handler = React.useRef(onLayout);
  handler.current = onLayout;
  React.useImperativeHandle(ref, () => el.current);
  React.useLayoutEffect(() => {
    if (!handler.current) return;
    const observer = new ResizeObserver(([entry]) => handler.current?.({ nativeEvent: { layout: entry.contentRect } }));
    observer.observe(el.current);
    return () => observer.disconnect();
  }, []);
  return React.createElement(
    "div",
    {
      ref: el,
      role:
        role ??
        (accessibilityRole === "progressbar" ||
        accessibilityRole === "tablist" ||
        accessibilityRole === "radiogroup"
          ? accessibilityRole
          : undefined),
      "aria-label": accessibilityLabel,
      "aria-valuemin": accessibilityValue?.min,
      "aria-valuemax": accessibilityValue?.max,
      "aria-valuenow": accessibilityValue?.now,
      "data-testid": testID,
      style: css,
      onPointerEnter,
      onPointerLeave,
    },
    children,
  );
});

export const ScrollView = React.forwardRef(function ScrollView(
  { style, contentContainerStyle, testID, children },
  ref,
) {
  const outer = toCssStyle(style, {
    display: "flex",
    flexDirection: "column",
    overflowY: "auto",
    overflowX: "hidden",
    boxSizing: "border-box",
    minHeight: 0,
  });
  const inner = toCssStyle(contentContainerStyle, {
    display: "flex",
    flexDirection: "column",
    boxSizing: "border-box",
  });
  return React.createElement(
    "div",
    { ref, "data-testid": testID, style: outer },
    React.createElement("div", { style: inner }, children),
  );
});

export function Text({ style, numberOfLines, testID, accessibilityRole, children }) {
  const css = toCssStyle(style, {
    boxSizing: "border-box",
    margin: 0, overflowWrap: "anywhere",
  });
  if (numberOfLines === 1) {
    css.overflow = "hidden";
    css.textOverflow = "ellipsis";
    css.whiteSpace = "nowrap";
  } else if (numberOfLines && numberOfLines > 1) {
    css.display = "-webkit-box";
    css.WebkitLineClamp = numberOfLines;
    css.WebkitBoxOrient = "vertical";
    css.overflow = "hidden";
  }
  return React.createElement(
    "span",
    {
      "data-testid": testID,
      role: accessibilityRole === "header" ? "heading" : undefined,
      "aria-level": accessibilityRole === "header" ? 1 : undefined,
      style: css,
    },
    children,
  );
}

export function Pressable({
  style,
  testID,
  disabled,
  accessibilityRole,
  accessibilityLabel,
  accessibilityState,
  onPress,
  onPointerEnter,
  onPointerLeave,
  onFocus,
  onBlur,
  children,
}) {
  const [pressed, setPressed] = React.useState(false);
  const resolved = typeof style === "function" ? style({ pressed }) : style;
  const css = toCssStyle(resolved, {
    display: "flex",
    flexDirection: "column",
    boxSizing: "border-box",
    position: "relative",
    userSelect: "none",
  });
  const role = accessibilityRole ?? "button";
  return React.createElement(
    "div",
    {
      role,
      tabIndex: disabled ? -1 : 0,
      "aria-label": accessibilityLabel,
      "aria-expanded": accessibilityState?.expanded,
      "aria-checked":
        accessibilityState?.checked !== undefined
          ? String(Boolean(accessibilityState.checked))
          : undefined,
      "aria-disabled": disabled ? "true" : undefined,
      "aria-selected":
        accessibilityState?.selected !== undefined
          ? String(Boolean(accessibilityState.selected))
          : undefined,
      "data-testid": testID,
      style: css,
      onPointerEnter,
      onPointerLeave,
      onFocus,
      onBlur,
      onPointerDown: () => !disabled && setPressed(true),
      onPointerUp: () => setPressed(false),
      onClick: (e) => {
        if (disabled) return;
        onPress?.(e);
      },
      onKeyDown: (e) => {
        if (disabled) return;
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onPress?.(e);
        }
      },
    },
    typeof children === "function" ? children({ pressed }) : children,
  );
}

export const TextInput = React.forwardRef(function TextInput(
  { style, testID, value, onChangeText, placeholder, onFocus, onBlur, multiline, numberOfLines, editable = true },
  ref,
) {
  const css = toCssStyle(style, {
    boxSizing: "border-box",
    fontFamily: "inherit",
    outlineStyle: "none",
    outlineWidth: "0px",
    boxShadow: "none",
  });
  const tag = multiline ? "textarea" : "input";
  return React.createElement(tag, {
    ref,
    "data-testid": testID,
    value: value ?? "",
    placeholder, onFocus, onBlur,
    rows: multiline ? numberOfLines ?? 3 : undefined,
    disabled: !editable,
    style: css,
    onChange: (e) => onChangeText?.(e.target.value),
  });
});
`;

export const PASEO_CLIENT_SHIM_SOURCE = `
import React from "react";

export function defineTranslations(def) {
  return {
    resources: def.resources,
    message(key) {
      return { key, __pluginMessage: true };
    },
  };
}

export function useTranslation() {
  const locale = window.__moonphaseHost?.locale ?? "zh-CN";
  return {
    locale,
    t: (key) => key,
  };
}

export function useRpc(contract) {
  return React.useCallback(
    (input) => window.__moonphaseRpc(contract.name, input ?? {}),
    [contract.name],
  );
}

export function useSettings() {
  const [rev, setRev] = React.useState(1);
  const values = window.__moonphaseHost?.settings ?? {
    defaultHorizon: "90d",
    stagnantDays: 14,
    autoSyncProjects: true,
    autoTrackActivity: true,
    showRowBadge: true,
    enableAgentTools: true,
  };
  return {
    status: "ready",
    values,
    revision: String(rev),
    saving: false,
    saveError: null,
    async save(next) {
      if (window.__moonphaseHost) window.__moonphaseHost.settings = next;
      setRev((r) => r + 1);
      return true;
    },
    async reset() {
      setRev((r) => r + 1);
      return true;
    },
    async reload() {},
  };
}

export function useWorkspaces(query) {
  const list = window.__moonphaseHost?.workspaces ?? [];
  const filtered = query?.where ? list.filter(query.where) : list;
  return filtered.map((w) => w.id);
}

export function useWorkspace(ref, selector) {
  const list = window.__moonphaseHost?.workspaces ?? [];
  const id = typeof ref === "string" ? ref : ref?.id;
  const ws = list.find((w) => w.id === id) ?? null;
  if (!ws) return null;
  return selector ? selector(ws) : ws;
}
`;

export const PASEO_UI_SHIM_SOURCE = `
import React from "react";
import { ScrollView as RnScrollView, TextInput as RnTextInput } from "react-native";

const LUCIDE_PATHS = {
  Plus: '<path d="M12 5v14M5 12h14"/>',
  RefreshCw: '<path d="M3 12a9 9 0 0 1 15-6.7L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-15 6.7L3 16"/><path d="M8 16H3v5"/>',
  Ellipsis: '<circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/><circle cx="5" cy="12" r="1"/>',
  ArrowLeft: '<path d="m12 19-7-7 7-7"/><path d="M19 12H5"/>',
  Pencil: '<path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/>',
  FolderOpen: '<path d="m6 14 1.5-2.9A2 2 0 0 1 9.24 10H20a2 2 0 0 1 1.94 2.5l-1.54 6a2 2 0 0 1-1.95 1.5H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H18a2 2 0 0 1 2 2v2"/>',
  FolderPlus: '<path d="M12 10v6M9 13h6"/><path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/>',
  Download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" x2="12" y1="15" y2="3"/>',
  Archive: '<rect width="20" height="5" x="2" y="3" rx="1"/><path d="M4 8v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8"/><path d="M10 12h4"/>',
  Settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z"/>',
  Trash2: '<path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/>',
  CircleAlert: '<circle cx="12" cy="12" r="10"/><line x1="12" x2="12" y1="8" y2="12"/><line x1="12" x2="12.01" y1="16" y2="16"/>',
  CircleCheck: '<circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/>',
  CircleDot: '<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="3" fill="currentColor"/>',
  Circle: '<circle cx="12" cy="12" r="10"/>',
  X: '<path d="M18 6 6 18M6 6l12 12"/>',
  ChevronRight: '<path d="m9 18 6-6-6-6"/>',
  ChevronDown: '<path d="m6 9 6 6 6-6"/>',
  Search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
  Check: '<path d="M20 6 9 17l-5-5"/>',
  Calendar: '<path d="M8 2v4"/><path d="M16 2v4"/><rect width="18" height="18" x="3" y="4" rx="2"/><path d="M3 10h18"/>',
  FileText: '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M10 9H8M16 13H8M16 17H8"/>',
  Maximize2: '<polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" x2="14" y1="3" y2="10"/><line x1="3" x2="10" y1="21" y2="14"/>',
};

export function Icon({ name, icon, size = 16, color = "currentColor" }) {
  const html = React.useMemo(() => {
    if (icon && typeof icon === "object" && typeof icon.svg === "string") {
      return {
        __html: icon.svg.replace("<svg ", '<svg width="' + size + '" height="' + size + '" '),
      };
    }
    const inner = LUCIDE_PATHS[name] ?? LUCIDE_PATHS.Circle;
    return {
      __html:
        '<svg xmlns="http://www.w3.org/2000/svg" width="' +
        size +
        '" height="' +
        size +
        '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' +
        inner +
        "</svg>",
    };
  }, [name, icon?.svg, size]);

  return React.createElement("span", {
    style: {
      display: "inline-flex",
      width: size + "px",
      height: size + "px",
      color,
      alignItems: "center",
      justifyContent: "center",
      flexShrink: 0,
      pointerEvents: "none",
    },
    dangerouslySetInnerHTML: html,
  });
}

export function Modal({ open, onOpenChange, title, children }) {
  React.useEffect(() => {
    if (!open) return;
    const onKey = (e) => {
      if (e.key === "Escape") onOpenChange(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onOpenChange]);

  if (!open) return null;
  const c = window.__moonphaseTheme?.colors ?? {
    surface1: "#24272e",
    border: "#353a44",
    foreground: "#d6ccbc",
    foregroundMuted: "#9c9993",
  };
  return React.createElement(
    "div",
    {
      role: "dialog",
      "aria-modal": "true",
      "aria-label": title,
      onClick: (e) => {
        if (e.target === e.currentTarget) onOpenChange(false);
      },
      style: {
        position: "fixed",
        inset: 0,
        backgroundColor: "rgba(0, 0, 0, 0.56)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "20px",
        zIndex: 999,
      },
    },
    React.createElement(
      "div",
      {
        style: {
          width: "100%",
          maxWidth: "520px",
          maxHeight: "88vh",
          display: "flex",
          flexDirection: "column",
          backgroundColor: c.surface1,
          border: "1px solid " + c.border,
          borderRadius: "6px",
          overflow: "hidden",
        },
      },
      React.createElement(
        "div",
        {
          style: {
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "14px 18px",
            borderBottom: "1px solid " + c.border,
          },
        },
        React.createElement(
          "span",
          { style: { color: c.foreground, fontSize: "15px", fontWeight: "600" } },
          title,
        ),
        React.createElement(
          "button",
          {
            type: "button",
            "aria-label": "Close",
            onClick: () => onOpenChange(false),
            style: {
              border: "none",
              background: "transparent",
              color: c.foregroundMuted,
              cursor: "pointer",
              padding: "4px",
              outline: "none",
            },
          },
          React.createElement(Icon, { name: "X", size: 16, color: c.foregroundMuted }),
        ),
      ),
      children,
    ),
  );
}

Modal.Content = function ModalContent({ children }) {
  return React.createElement(
    "div",
    { style: { padding: "18px", overflowY: "auto" } },
    children,
  );
};

export const ScrollView = RnScrollView;
export const TextInput = RnTextInput;

export function Loading() {
  return React.createElement("div", { style: { padding: "24px", opacity: 0.6 } }, "Loading...");
}

export function useToast() {
  return React.useMemo(
    () => ({
      show(message) {
        if (window.__moonphaseToasts) window.__moonphaseToasts.push(message);
      },
      error(message) {
        if (window.__moonphaseToasts) window.__moonphaseToasts.push("ERROR: " + message);
      },
    }),
    [],
  );
}

export async function copyText() {}

export function SettingsSection({ title, children }) {
  const c = window.__moonphaseTheme?.colors ?? { foreground: "#d6ccbc" };
  return React.createElement(
    "div",
    { style: { display: "flex", flexDirection: "column", gap: "8px" } },
    React.createElement("span", { style: { color: c.foreground, fontSize: "13px", fontWeight: "600" } }, title),
    children,
  );
}

export function SettingsCard({ children }) {
  const c = window.__moonphaseTheme?.colors ?? { surface1: "#24272e", border: "#353a44" };
  return React.createElement(
    "div",
    {
      style: {
        display: "flex",
        flexDirection: "column",
        backgroundColor: c.surface1,
        border: "1px solid " + c.border,
        borderRadius: "6px",
        overflow: "hidden",
      },
    },
    children,
  );
}

export function SettingsRow({ label, hint, children }) {
  const c = window.__moonphaseTheme?.colors ?? { foreground: "#d6ccbc", foregroundMuted: "#9c9993", border: "#353a44" };
  return React.createElement(
    "div",
    {
      style: {
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: "12px",
        padding: "12px 16px",
        borderBottom: "1px solid " + c.border,
      },
    },
    React.createElement(
      "div",
      { style: { display: "flex", flexDirection: "column", gap: "2px", flex: 1 } },
      React.createElement("span", { style: { color: c.foreground, fontSize: "13px", fontWeight: "500" } }, label),
      hint ? React.createElement("span", { style: { color: c.foregroundMuted, fontSize: "12px" } }, hint) : null,
    ),
    children,
  );
}

export function SettingsSwitch({ label, hint, value, onValueChange }) {
  const c = window.__moonphaseTheme?.colors ?? { accent: "#916db0", surface2: "#2a2e36" };
  return React.createElement(
    SettingsRow,
    { label, hint },
    React.createElement(
      "button",
      {
        type: "button",
        role: "switch",
        "aria-checked": value ? "true" : "false",
        onClick: () => onValueChange(!value),
        style: {
          width: "36px",
          height: "20px",
          borderRadius: "10px",
          border: "none",
          backgroundColor: value ? c.accent : c.surface2,
          cursor: "pointer",
          outline: "none",
        },
      },
      null,
    ),
  );
}

export function SettingsSelect({ label, hint, value, options, onValueChange }) {
  const c = window.__moonphaseTheme?.colors ?? { surface0: "#1c1e23", foreground: "#d6ccbc", border: "#353a44" };
  return React.createElement(
    SettingsRow,
    { label, hint },
    React.createElement(
      "select",
      {
        value,
        onChange: (e) => onValueChange(e.target.value),
        style: {
          backgroundColor: c.surface0,
          color: c.foreground,
          border: "1px solid " + c.border,
          borderRadius: "4px",
          padding: "5px 8px",
          fontSize: "12px",
          outline: "none",
        },
      },
      options.map((opt) => React.createElement("option", { key: opt.value, value: opt.value }, opt.label)),
    ),
  );
}

export function SettingsInput({ label, hint, initialValue, onChangeText }) {
  const c = window.__moonphaseTheme?.colors ?? { surface0: "#1c1e23", foreground: "#d6ccbc", border: "#353a44" };
  return React.createElement(
    SettingsRow,
    { label, hint },
    React.createElement("input", {
      defaultValue: initialValue,
      onChange: (e) => onChangeText(e.target.value),
      style: {
        width: "76px",
        backgroundColor: c.surface0,
        color: c.foreground,
        border: "1px solid " + c.border,
        borderRadius: "4px",
        padding: "5px 8px",
        fontSize: "12px",
        outline: "none",
      },
    }),
  );
}

export function SettingsAction({ label, hint, actionLabel, onPress }) {
  const c = window.__moonphaseTheme?.colors ?? { surface2: "#2a2e36", foreground: "#d6ccbc", border: "#353a44" };
  return React.createElement(
    SettingsRow,
    { label, hint },
    React.createElement(
      "button",
      {
        type: "button",
        onClick: onPress,
        style: {
          backgroundColor: c.surface2,
          color: c.foreground,
          border: "1px solid " + c.border,
          borderRadius: "4px",
          padding: "6px 12px",
          fontSize: "12px",
          cursor: "pointer",
          outline: "none",
        },
      },
      actionLabel,
    ),
  );
}

export function SidebarRow() { return null; }
export function WorkspaceRowBadge() { return null; }
`;
