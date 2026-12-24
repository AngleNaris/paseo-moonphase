import type { PluginClientContext, PluginScreenProps } from "@getpaseo/plugin/client";
import { useEffect } from "react";
import { MOONPHASE_SVG_ICON } from "./client/icons";
import { moonphaseMessages } from "./client/i18n";
import { MoonphaseRowBadge } from "./client/MoonphaseRowBadge";
import { MoonphaseScreen } from "./client/MoonphaseScreen";
import { MoonphaseSidebarItem } from "./client/MoonphaseSidebarItem";
import { MoonphaseWorkspacePanel } from "./client/MoonphaseWorkspacePanel";
import { publishMoonphaseEvent } from "./client/store";
import { registerSidebarBadges } from "./client/sidebar-badges";
import { moonphaseEventsSubscription } from "./shared/contracts";

export default function contribute(client: PluginClientContext) {
  let disposed = false;
  let hostId: string | null = null;
  let removeBadges: (() => void) | undefined;
  function bindHost(id: string | undefined) {
    if (disposed || !id || hostId === id) return;
    removeBadges?.();
    hostId = id;
    removeBadges = registerSidebarBadges(id, client);
  }
  function resolveHost() {
    if (hostId || disposed) return;
    void client.paseo.hosts?.list?.()
      .then(hosts => bindHost(hosts?.self?.serverId))
      .catch(() => {}); // Retry on reconnect if the host was offline on startup.
  }
  let subHandle: ReturnType<PluginClientContext["subscribe"]> | undefined;
  let retryTimer: ReturnType<typeof setTimeout> | null = null;
  let retries = 0;

  const connectStream = () => {
    if (disposed) return;
    try {
      subHandle?.();
    } catch {
      // Ignore cleanup error before reconnect.
    }
    try {
      subHandle = client.subscribe(
        moonphaseEventsSubscription,
        {},
        (event) => {
          retries = 0;
          if (hostId) {
            publishMoonphaseEvent(hostId, event);
          } else if (event.type === "connected") {
            resolveHost();
          }
        },
        {
          onClosed() {
            if (disposed) return;
            retries = Math.min(retries + 1, 6);
            const delayMs = Math.min(30_000, 1_000 * 2 ** (retries - 1));
            retryTimer = setTimeout(() => {
              retryTimer = null;
              connectStream();
            }, delayMs);
          },
        },
      );
    } catch {
      if (!disposed) retryTimer = setTimeout(connectStream, 5_000);
    }
  };

  resolveHost();
  connectStream();

  // Plain wrapper functions (never React.memo) as required by Paseo plugin validation.
  function BoundMoonphaseScreen(props: PluginScreenProps) {
    useEffect(() => bindHost(props.host.id), [props.host.id]);
    return <MoonphaseScreen {...props} />;
  }

  const removeScreen = client.addScreen({
    id: "moonphase",
    title: moonphaseMessages.message("plugin.title"),
    Component: BoundMoonphaseScreen,
  });

  const removeSidebarItem = client.addSidebarHeaderItem({
    id: "moonphase-nav",
    title: moonphaseMessages.message("plugin.title"),
    Component: MoonphaseSidebarItem,
  });

  const removeWorkspacePanel = client.addWorkspacePanel({
    id: "moonphase-workspace",
    title: moonphaseMessages.message("plugin.panelTitle"),
    icon: MOONPHASE_SVG_ICON,
    locations: ["workspace", "explorer"],
    minWidth: 300,
    Component: MoonphaseWorkspacePanel,
  });

  const removeRowBadge = client.addWorkspaceRowBadgeItem({
    id: "moonphase-row-badge",
    title: moonphaseMessages.message("plugin.rowBadgeTitle"),
    icon: MOONPHASE_SVG_ICON,
    Component: MoonphaseRowBadge,
  });

  const removeOpenCmd = client.addCommandCenterItem({
    id: "open-moonphase",
    title: moonphaseMessages.message("plugin.openOverviewCmd"),
    icon: MOONPHASE_SVG_ICON,
    keywords: ["moonphase", "progress", "timeline", "roadmap", "月相仪", "进度", "里程碑"],
    context: "global",
    onSelect({ openScreen }) {
      openScreen({ screenId: "moonphase" });
    },
  });

  const removeOpenPanelCmd = client.addCommandCenterItem({
    id: "open-moonphase-panel",
    title: moonphaseMessages.message("plugin.openPanelCmd"),
    icon: MOONPHASE_SVG_ICON,
    keywords: ["moonphase", "panel", "月相", "进度"],
    context: "workspace",
    onSelect({ workspaceLayout, openPanel }) {
      if (workspaceLayout && typeof workspaceLayout.open === "function") {
        workspaceLayout.open({ panelId: "moonphase-workspace" });
      } else {
        openPanel("moonphase-workspace", { location: "explorer" });
      }
    },
  });

  return () => {
    disposed = true;
    removeBadges?.();
    if (retryTimer) {
      clearTimeout(retryTimer);
      retryTimer = null;
    }
    try {
      subHandle?.();
    } catch {
      // Ignore subscription cleanup failure on teardown.
    }
    removeOpenPanelCmd();
    removeOpenCmd();
    removeRowBadge();
    removeWorkspacePanel();
    removeSidebarItem();
    removeScreen();
  };
}
