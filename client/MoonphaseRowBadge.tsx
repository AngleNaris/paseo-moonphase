import {
  type PluginWorkspaceRowBadgeItemProps,
  useTranslation,
  useWorkspace,
} from "@getpaseo/plugin/client";
import { WorkspaceRowBadge } from "@getpaseo/plugin/client/ui";
import { useMemo } from "react";
import { isProjectStagnant, normalizePathKey } from "../shared/moonphase";
import { PHASE_SVG_ICONS } from "./icons";
import { formatPhaseLabel, isZhLocale, moonphaseMessages } from "./i18n";
import { useMoonphaseSettingsValues, useMoonphaseState } from "./store";

export function MoonphaseRowBadge({ host, workspaceId }: PluginWorkspaceRowBadgeItemProps) {
  const { locale } = useTranslation(moonphaseMessages);
  const zh = isZhLocale(locale);
  const settings = useMoonphaseSettingsValues();
  const workspace = useWorkspace(workspaceId, (ws) => ({
    projectId: ws.projectId,
    projectRootPath: ws.projectRootPath,
    directory: ws.directory,
  }));
  const stateQuery = useMoonphaseState(host.id, false);

  const project = useMemo(() => {
    if (!settings.showRowBadge || !workspace || !stateQuery.data) return null;
    const list = stateQuery.data.projects;
    const byId = list.find((p) => !p.archived && p.paseoProjectId === workspace.projectId);
    if (byId) return byId;
    const norm = normalizePathKey(workspace.projectRootPath || workspace.directory);
    if (!norm) return null;
    return list.find((p) => !p.archived && normalizePathKey(p.rootPath) === norm) ?? null;
  }, [settings.showRowBadge, workspace, stateQuery.data]);

  if (!project) return null;

  const stagnant = isProjectStagnant(project, settings.stagnantDays);
  const tone =
    project.phase === "full_moon"
      ? "success"
      : stagnant
        ? "warning"
        : "muted";
  const label = `${formatPhaseLabel(project.phase, zh, true)} ${project.progress}%`;

  return (
    <WorkspaceRowBadge
      icon={PHASE_SVG_ICONS[project.phase]}
      label={label}
      tone={tone}
    />
  );
}
