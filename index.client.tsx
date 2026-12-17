import type { PluginClientContext, PluginScreenProps } from "@getpaseo/plugin/client";
import { MOONPHASE_SVG_ICON } from "./client/icons";
import { moonphaseMessages } from "./client/i18n";
import { MoonphaseRowBadge } from "./client/MoonphaseRowBadge";
import { MoonphaseScreen } from "./client/MoonphaseScreen";
import { MoonphaseSettingsScreen } from "./client/MoonphaseSettingsScreen";
import { MoonphaseSidebarItem } from "./client/MoonphaseSidebarItem";
import { MoonphaseWorkspacePanel } from "./client/MoonphaseWorkspacePanel";
import { publishMoonphaseEvent } from "./client/store";
import {
  logProgressRpc,
  moonphaseEventsSubscription,
  syncProjectSignalsRpc,
  upsertMilestoneRpc,
  upsertProjectRpc,
} from "./shared/contracts";
import { parseSlashMoonInput } from "./shared/moonphase";

export default function contribute(client: PluginClientContext) {
  let disposed = false;
  let hostId: string | null = null;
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
      // Ignore if subscription is unavailable during host bootstrap.
    }
  };

  void client.paseo.hosts
    ?.list?.()
    .then((hosts) => {
      if (disposed) return;
      hostId = hosts?.self?.serverId ?? null;
    })
    .catch(() => {});

  connectStream();

  // Plain wrapper functions (never React.memo) as required by Paseo plugin validation.
  function BoundMoonphaseScreen(props: PluginScreenProps) {
    if (!hostId && props.host.id) {
      hostId = props.host.id;
    }
    return (
      <MoonphaseScreen
        {...props}
        onOpenSettings={() => {
          client.openSettings("moonphase-settings");
        }}
      />
    );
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

  const removeSlash = client.addSlashCommand({
    name: "moon",
    description: moonphaseMessages.message("plugin.slashDesc"),
    argumentHint: moonphaseMessages.message("plugin.slashHint"),
    context: "workspace",
    async onSubmit({ args, workspace, rpc, openScreen }) {
      const trimmed = args.trim();
      if (!trimmed) {
        openScreen({ screenId: "moonphase" });
        return;
      }
      if (/^sync$/i.test(trimmed)) {
        await rpc(syncProjectSignalsRpc, { includeGit: true, includeStarcode: true });
        return;
      }
      const msMatch = /^(?:ms|milestone|里程碑)\s+(.+)$/i.exec(trimmed);
      if (msMatch?.[1]) {
        const up = await rpc(upsertProjectRpc, {
          name: workspace.projectDisplayName || workspace.name,
          paseoProjectId: workspace.projectId,
          rootPath: workspace.projectRootPath || workspace.directory,
        });
        await rpc(upsertMilestoneRpc, {
          projectId: up.project.id,
          title: msMatch[1].trim(),
          status: "planned",
        });
        return;
      }
      const parsed = parseSlashMoonInput(trimmed);
      if (!parsed.title) {
        openScreen({ screenId: "moonphase" });
        return;
      }
      await rpc(logProgressRpc, {
        paseoProjectId: workspace.projectId,
        projectName: workspace.projectDisplayName || workspace.name,
        rootPath: workspace.projectRootPath || workspace.directory,
        workspaceId: workspace.id,
        kind: parsed.kind,
        title: parsed.title,
        ...(parsed.progress !== undefined ? { progressAfter: parsed.progress } : {}),
        ...(parsed.phase !== undefined ? { phaseAfter: parsed.phase } : {}),
        source: "slash",
      });
    },
  });

  const removeSettings = client.addSettingsScreen({
    id: "moonphase-settings",
    title: moonphaseMessages.message("plugin.settingsTitle"),
    icon: MOONPHASE_SVG_ICON,
    Component: MoonphaseSettingsScreen,
  });

  return () => {
    disposed = true;
    if (retryTimer) {
      clearTimeout(retryTimer);
      retryTimer = null;
    }
    try {
      subHandle?.();
    } catch {
      // Ignore subscription cleanup failure on teardown.
    }
    removeSettings();
    removeSlash();
    removeOpenPanelCmd();
    removeOpenCmd();
    removeRowBadge();
    removeWorkspacePanel();
    removeSidebarItem();
    removeScreen();
  };
}
