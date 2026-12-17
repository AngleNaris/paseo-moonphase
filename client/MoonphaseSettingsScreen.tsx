import {
  type PluginSurfaceProps,
  useRpc,
  useSettings,
  useTranslation,
} from "@getpaseo/plugin/client";
import {
  copyText,
  Loading,
  ScrollView,
  SettingsAction,
  SettingsCard,
  SettingsInput,
  SettingsRow,
  SettingsSection,
  SettingsSelect,
  SettingsSwitch,
  useToast,
} from "@getpaseo/plugin/client/ui";
import { useState } from "react";
import { Text, View } from "react-native";
import {
  exportBackupRpc,
  moonphaseSettings,
  type MoonSettings,
} from "../shared/contracts";
import { toDateKey, type MoonHorizon } from "../shared/moonphase";
import { formatHorizonLabel, isZhLocale, moonphaseMessages } from "./i18n";
import { useMoonphaseState } from "./store";
import { downloadWebTextFile } from "./web";

export function MoonphaseSettingsScreen({ theme, host, layout }: PluginSurfaceProps) {
  const { locale } = useTranslation(moonphaseMessages);
  const zh = isZhLocale(locale);
  const toast = useToast();
  const settings = useSettings(moonphaseSettings);
  const stateQuery = useMoonphaseState(host.id, false);
  const exportBackup = useRpc(exportBackupRpc);
  const [stagnantError, setStagnantError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  const c = theme.colors;
  const smFont = theme.fontSize?.sm ?? 12;

  if (settings.status === "loading") {
    return (
      <View style={{ flex: 1, backgroundColor: c.surface0 }}>
        <Loading />
      </View>
    );
  }

  if (settings.status === "error" || settings.status === "invalid") {
    return (
      <View style={{ flex: 1, padding: 20, backgroundColor: c.surface0, gap: 10 }}>
        <Text style={{ color: c.statusDanger, fontSize: smFont }}>{settings.error}</Text>
      </View>
    );
  }

  const values = settings.values;
  const savePatch = async (patch: Partial<MoonSettings>) => {
    const next: MoonSettings = { ...values, ...patch };
    const ok = await settings.save(next, settings.revision);
    if (!ok) {
      await settings.reload();
      toast.error(zh ? "设置保存冲突，已重新加载" : "Settings conflict; reloaded");
    }
  };

  const handleExport = async (format: "markdown" | "json") => {
    setExporting(true);
    try {
      const res = await exportBackup({ horizon: values.defaultHorizon });
      const stamp = toDateKey(res.exportedAt);
      const content = format === "markdown" ? res.markdown : res.json;
      const filename =
        format === "markdown"
          ? `moonphase-review-${values.defaultHorizon}-${stamp}.md`
          : `moonphase-backup-${stamp}.json`;
      const ok = downloadWebTextFile(
        filename,
        content,
        format === "markdown" ? "text/markdown;charset=utf-8" : "application/json;charset=utf-8",
      );
      if (ok) {
        toast.show(zh ? `已导出 ${filename}` : `Exported ${filename}`, { variant: "success" });
      } else {
        await copyText(content);
        toast.show(zh ? "已复制到剪贴板" : "Copied to clipboard", { variant: "success" });
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setExporting(false);
    }
  };

  const horizonOptions: readonly { label: string; value: MoonHorizon }[] = [
    { value: "30d", label: formatHorizonLabel("30d", zh) },
    { value: "90d", label: formatHorizonLabel("90d", zh) },
    { value: "180d", label: formatHorizonLabel("180d", zh) },
    { value: "all", label: formatHorizonLabel("all", zh) },
  ];

  return (
    <View testID="moonphase-settings-screen" style={{ flex: 1, backgroundColor: c.surface0 }}>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{
          padding: layout.compact ? 14 : 24,
          gap: 20,
          maxWidth: 760,
          width: "100%",
          alignSelf: "center",
        }}
      >
        <SettingsSection title={zh ? "长期进度追踪" : "Long-Horizon Tracking"}>
          <SettingsCard>
            <SettingsSelect
              label={zh ? "默认观察周期" : "Default time horizon"}
              hint={
                zh
                  ? "打开月相仪总览与趋势图时默认展示的时间跨度。"
                  : "Initial time span shown in Overview and Trend charts."
              }
              value={values.defaultHorizon}
              options={horizonOptions}
              disabled={settings.saving}
              onValueChange={(next) => void savePatch({ defaultHorizon: next })}
            />

            <SettingsInput
              label={zh ? "久未推进提醒天数" : "Quiet reminder threshold (days)"}
              hint={
                zh
                  ? "活跃项目超过该天数未记录新进展时显示温和提醒（1–365）。"
                  : "Highlight active projects with no progress updates for this many days (1–365)."
              }
              error={stagnantError}
              initialValue={String(values.stagnantDays)}
              placeholder="14"
              disabled={settings.saving}
              onChangeText={(text) => {
                const trimmed = text.trim();
                if (!trimmed) return;
                const n = Number(trimmed);
                if (!Number.isInteger(n) || n < 1 || n > 365) {
                  setStagnantError(zh ? "请输入 1 到 365 之间的整数" : "Enter an integer between 1 and 365");
                  return;
                }
                setStagnantError(null);
                if (n !== values.stagnantDays) {
                  void savePatch({ stagnantDays: n });
                }
              }}
            />

            <SettingsSwitch
              label={zh ? "自动同步 Paseo 项目" : "Auto-sync Paseo projects"}
              hint={
                zh
                  ? "打开月相仪时自动纳入新出现的 Paseo 项目。"
                  : "Import newly discovered Paseo projects automatically."
              }
              value={values.autoSyncProjects}
              disabled={settings.saving}
              onValueChange={(next) => void savePatch({ autoSyncProjects: next })}
            />

            <SettingsSwitch
              label={zh ? "被动记录按日活跃脉冲" : "Passive daily activity pulses"}
              hint={
                zh
                  ? "将已完成的工作区会话按日汇总到推进节律热力图（零模型消耗）。"
                  : "Aggregate completed sessions per day into the activity rhythm chart."
              }
              value={values.autoTrackActivity}
              disabled={settings.saving}
              onValueChange={(next) => void savePatch({ autoTrackActivity: next })}
            />

            <SettingsSwitch
              label={zh ? "工作区行显示月相徽标" : "Workspace row badge"}
              hint={
                zh
                  ? "在侧栏已追踪工作区下方轻提示当前月相与完成度。"
                  : "Show phase and progress under tracked workspaces in the sidebar."
              }
              value={values.showRowBadge}
              disabled={settings.saving}
              onValueChange={(next) => void savePatch({ showRowBadge: next })}
            />

            <SettingsSwitch
              label={zh ? "向智能体开放进度读写工具" : "Agent progress tools"}
              hint={
                zh
                  ? "允许交互式智能体读取当前项目长期进度或代为记录阶段进展。"
                  : "Expose moonphase_get_progress and moonphase_log_progress to interactive agents."
              }
              value={values.enableAgentTools}
              disabled={settings.saving}
              onValueChange={(next) => void savePatch({ enableAgentTools: next })}
            />
          </SettingsCard>
        </SettingsSection>

        <SettingsSection title={zh ? "数据与复盘导出" : "Data & Review Export"}>
          <SettingsCard>
            <SettingsRow
              label={zh ? "本地数据路径" : "Local store path"}
              hint={stateQuery.data?.storagePath ?? "~/.paseo/plugin-data/paseo-moonphase/moonphase-store.json"}
            />
            <SettingsAction
              label={zh ? "导出 Markdown 长期复盘" : "Export Markdown review"}
              hint={
                zh
                  ? "按当前默认观察周期汇总所有项目月相、阻碍与时间线。"
                  : "Export a Markdown retrospective report for the default horizon."
              }
              actionLabel={zh ? "导出复盘" : "Export MD"}
              disabled={exporting}
              onPress={() => void handleExport("markdown")}
            />
            <SettingsAction
              label={zh ? "导出 JSON 完整备份" : "Export JSON backup"}
              hint={
                zh
                  ? "备份所有项目、里程碑、历史时间线与走势快照。"
                  : "Export a full JSON snapshot of all projects, milestones, and history."
              }
              actionLabel={zh ? "导出 JSON" : "Export JSON"}
              disabled={exporting}
              onPress={() => void handleExport("json")}
            />
          </SettingsCard>
        </SettingsSection>
      </ScrollView>
    </View>
  );
}
