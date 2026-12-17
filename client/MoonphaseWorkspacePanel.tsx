import {
  type PluginWorkspacePanelProps,
  useTranslation,
  useWorkspace,
} from "@getpaseo/plugin/client";
import { Icon, Loading, ScrollView } from "@getpaseo/plugin/client/ui";
import { Text, View } from "react-native";
import { isZhLocale, moonphaseMessages } from "./i18n";
import { MOONPHASE_ORBIT_EMBLEM } from "./icons";
import { projectProgress, workspaceProject } from "./progress";
import { Action, ink, Notice, ProjectReadout, typeScale } from "./ProjectReadout";
import { useMoonphaseState } from "./store";
import { isDarkColor, webScrollbarStyle, withAlpha } from "./web";

export function MoonphaseWorkspacePanel({
  theme,
  host,
  workspaceId,
  openScreen,
}: PluginWorkspacePanelProps) {
  const zh = isZhLocale(useTranslation(moonphaseMessages).locale);
  const workspace = useWorkspace(workspaceId);
  const query = useMoonphaseState(host.id);
  const state = query.data;
  const c = theme.colors;
  const f = theme.fontSize;
  const t = typeScale(f);
  const dark = isDarkColor(c.surface0);
  const accent = ink("active", c);
  const project = state && workspace && workspaceProject(state.projects, workspace);
  const error = query.isError || state?.storageError;
  const scrollStyle = webScrollbarStyle(withAlpha(c.border, dark ? 0.9 : 0.78));

  return (
    <ScrollView
      testID="moonphase-workspace-panel"
      style={[{ flex: 1, backgroundColor: c.surface0 }, scrollStyle]}
      contentContainerStyle={{
        padding: 12,
        gap: 12,
        flexGrow: 1,
      }}
    >
      {!state && query.isLoading && <Loading />}
      {error && (
        <Notice
          c={c}
          tone={c.statusWarning}
          text={
            zh
              ? "暂时无法更新，稍后会自动重试。"
              : "Updates unavailable. Retrying automatically."
          }
        />
      )}
      {project && state ? (
        <ProjectReadout
          item={projectProgress(state, project)}
          c={c}
          f={f}
          zh={zh}
          compact
          key={project.id}
          now={new Date(query.dataUpdatedAt)}
        />
      ) : (
        state &&
        !error && (
          <View
            style={{
              flex: 1,
              minHeight: 240,
              justifyContent: "center",
              alignItems: "center",
              paddingHorizontal: 14,
              paddingVertical: 22,
              gap: 10,
            }}
          >
            <Icon
              icon={MOONPHASE_ORBIT_EMBLEM}
              size={44}
              color={withAlpha(accent, dark ? 0.85 : 0.78)}
            />
            <Text
              style={{
                fontSize: t.base + 0.5,
                fontWeight: "600",
                color: c.foreground,
                textAlign: "center",
              }}
            >
              {zh ? "尚未跟踪此项目" : "Project not followed"}
            </Text>
            <Text
              style={{
                fontSize: t.sm + 0.5,
                lineHeight: 18,
                color: c.foregroundMuted,
                textAlign: "center",
                maxWidth: 250,
              }}
            >
              {zh
                ? "可在月相仪的「管理项目」中选择，选中后会自动记录进展与计划。"
                : "Select this project in Moonphase under Manage projects to follow updates."}
            </Text>
            {typeof openScreen === "function" && (
              <Action
                c={c}
                variant="surface"
                onPress={() => openScreen({ screenId: "moonphase" })}
                style={{
                  marginTop: 2,
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 6,
                  paddingVertical: 7,
                  paddingHorizontal: 12,
                }}
              >
                <Icon name="FolderOpen" size={13} color={accent} />
                <Text style={{ fontSize: t.sm + 0.5, fontWeight: "500", color: c.foreground }}>
                  {zh ? "打开月相仪" : "Open Moonphase"}
                </Text>
              </Action>
            )}
          </View>
        )
      )}
    </ScrollView>
  );
}
