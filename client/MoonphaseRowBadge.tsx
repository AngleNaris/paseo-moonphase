import { type PluginWorkspaceRowBadgeItemProps, useTranslation, useWorkspace } from "@getpaseo/plugin/client";
import { WorkspaceRowBadge } from "@getpaseo/plugin/client/ui";
import { PHASE_SVG_ICONS } from "./icons";
import { isZhLocale, moonphaseMessages } from "./i18n";
import { groups, projectProgress, workspaceProject } from "./progress";
import { useMoonphaseSettingsValues, useMoonphaseState } from "./store";

export function MoonphaseRowBadge({ host, workspaceId }: PluginWorkspaceRowBadgeItemProps) {
  const zh = isZhLocale(useTranslation(moonphaseMessages).locale);
  const settings = useMoonphaseSettingsValues();
  const workspace = useWorkspace(workspaceId);
  const state = useMoonphaseState(host.id, false).data;
  if (!settings.showRowBadge || !workspace || !state) return null;
  const project = workspaceProject(state.projects, workspace);
  if (!project || project.archived) return null;
  const { phase, status, percent } = projectProgress(state, project);
  if (status === "unknown") return null;
  const label = status === "active" ? percent + "%" : groups[status][zh ? 0 : 1];
  return <WorkspaceRowBadge icon={PHASE_SVG_ICONS[phase]} label={label}
    tone={status === "done" ? "success" : status === "blocked" ? "warning" : "muted"} />;
}
