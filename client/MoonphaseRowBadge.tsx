import { type PluginWorkspaceRowBadgeItemProps, useTranslation, useWorkspace } from "@getpaseo/plugin/client";
import { WorkspaceRowBadge } from "@getpaseo/plugin/client/ui";
import { projectBadge } from "./sidebar-badges";
import { isZhLocale, moonphaseMessages } from "./i18n";
import { workspaceProject } from "./progress";
import { useMoonphaseSettingsValues, useMoonphaseState } from "./store";

export function MoonphaseRowBadge({ host, workspaceId }: PluginWorkspaceRowBadgeItemProps) {
  const zh = isZhLocale(useTranslation(moonphaseMessages).locale);
  const settings = useMoonphaseSettingsValues();
  const workspace = useWorkspace(workspaceId);
  const state = useMoonphaseState(host.id, false).data;
  if (!settings.showRowBadge || !workspace || !state) return null;
  const project = workspaceProject(state.projects, workspace);
  const badge = project && projectBadge(state, project, zh);
  return badge ? <WorkspaceRowBadge {...badge} /> : null;
}
