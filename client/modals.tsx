import type { PluginTheme } from "@getpaseo/plugin";
import { copyText, Icon, Modal, TextInput, useToast } from "@getpaseo/plugin/client/ui";
import { useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";
import type { MoonProgressEntry, MoonProject, MoonProposal } from "../shared/contracts";
import {
  MOON_ENTRY_KINDS,
  MOON_PHASES,
  clampProgress,
  toDateKey,
  type MoonEntryKind,
  type MoonHorizon,
  type MoonPhase,
  type MoonProgressMode,
} from "../shared/moonphase";
import { PHASE_SVG_ICONS } from "./icons";
import { formatEntryKind, formatPhaseLabel } from "./i18n";
import { downloadWebTextFile, isDarkColor, NO_OUTLINE_WEB, WEB_CURSOR_POINTER, withAlpha } from "./web";

const PROGRESS_PRESETS = [0, 25, 50, 75, 100] as const;

export interface LogProgressModalProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly projects: readonly MoonProject[];
  readonly defaultProjectId?: string | null;
  readonly theme: PluginTheme;
  readonly zh: boolean;
  readonly saving: boolean;
  readonly onSubmit: (payload: {
    projectId: string;
    kind: MoonEntryKind;
    title: string;
    detail?: string;
    progressAfter?: number;
    phaseAfter?: MoonPhase;
    occurredAt?: string;
  }) => Promise<void>;
}

export function LogProgressModal({
  open,
  onOpenChange,
  projects,
  defaultProjectId,
  theme,
  zh,
  saving,
  onSubmit,
}: LogProgressModalProps) {
  const c = theme.colors;
  const dark = isDarkColor(c.surface0);
  const smFont = theme.fontSize?.sm ?? 12;
  const baseFont = theme.fontSize?.base ?? 14;
  const activeProjects = projects.filter((p) => !p.archived);

  const [projectId, setProjectId] = useState<string>(defaultProjectId ?? activeProjects[0]?.id ?? "");
  const [kind, setKind] = useState<MoonEntryKind>("checkpoint");
  const [title, setTitle] = useState("");
  const [detail, setDetail] = useState("");
  const [progressText, setProgressText] = useState("");
  const [phaseOverride, setPhaseOverride] = useState<MoonPhase | "">("");
  const [dateKey, setDateKey] = useState(() => toDateKey(new Date()));
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const picked =
      activeProjects.find((p) => p.id === defaultProjectId) ??
      activeProjects[0];
    setProjectId(picked?.id ?? "");
    setKind("checkpoint");
    setTitle("");
    setDetail("");
    setProgressText(picked ? String(picked.progress) : "");
    setPhaseOverride("");
    setDateKey(toDateKey(new Date()));
    setError(null);
  }, [open, defaultProjectId]);

  const handleProjectPick = (id: string) => {
    setProjectId(id);
    const p = activeProjects.find((item) => item.id === id);
    if (p) setProgressText(String(p.progress));
  };

  const handleSave = async () => {
    if (!projectId) {
      setError(zh ? "请先选择一个项目" : "Select a project first");
      return;
    }
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setError(zh ? "请填写本次进展摘要" : "Enter a progress summary");
      return;
    }
    let progressAfter: number | undefined;
    if (progressText.trim() !== "") {
      const parsed = Number(progressText.trim());
      if (!Number.isFinite(parsed) || parsed < 0 || parsed > 100) {
        setError(zh ? "进度请输入 0 到 100 的整数" : "Progress must be between 0 and 100");
        return;
      }
      progressAfter = clampProgress(parsed);
    }
    const cleanDate = dateKey.trim();
    if (cleanDate && !/^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) {
      setError(zh ? "日期格式请使用 YYYY-MM-DD" : "Use YYYY-MM-DD date format");
      return;
    }
    const isToday = cleanDate === toDateKey(new Date());
    setError(null);
    try {
      await onSubmit({
        projectId,
        kind,
        title: cleanTitle,
        ...(detail.trim() ? { detail: detail.trim() } : {}),
        ...(progressAfter !== undefined ? { progressAfter } : {}),
        ...(phaseOverride ? { phaseAfter: phaseOverride } : {}),
        ...(cleanDate && !isToday ? { occurredAt: `${cleanDate}T12:00:00.000Z` } : {}),
      });
      onOpenChange(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const inputStyle = {
    borderWidth: 1,
    borderColor: c.border,
    borderRadius: 4,
    backgroundColor: c.surface0,
    color: c.foreground,
    fontSize: baseFont,
    paddingHorizontal: 10,
    paddingVertical: 8,
  };

  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title={zh ? "记录项目进展" : "Log Project Progress"}
    >
      <Modal.Content>
        <View testID="moonphase-log-modal" style={{ gap: 14 }}>
          {activeProjects.length > 0 ? (
            <View style={{ gap: 6 }}>
              <Text style={{ color: c.foregroundMuted, fontSize: smFont }}>
                {zh ? "目标项目" : "Project"}
              </Text>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                {activeProjects.map((p) => {
                  const selected = p.id === projectId;
                  return (
                    <Pressable
                      key={p.id}
                      testID={`log-modal-project-${p.id}`}
                      accessibilityRole="button"
                      onPress={() => handleProjectPick(p.id)}
                      style={[
                        {
                          paddingHorizontal: 10,
                          paddingVertical: 5,
                          borderRadius: 4,
                          borderWidth: 1,
                          borderColor: selected ? c.accent : c.border,
                          backgroundColor: selected
                            ? withAlpha(c.accent, dark ? 0.22 : 0.12)
                            : c.surface2,
                        },
                        NO_OUTLINE_WEB,
                        WEB_CURSOR_POINTER,
                      ]}
                    >
                      <Text
                        style={{
                          color: selected ? c.foreground : c.foregroundMuted,
                          fontSize: smFont,
                          fontWeight: selected ? "600" : "400",
                        }}
                      >
                        {p.name}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          ) : null}

          <View style={{ gap: 6 }}>
            <Text style={{ color: c.foregroundMuted, fontSize: smFont }}>
              {zh ? "记录类型" : "Entry type"}
            </Text>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
              {MOON_ENTRY_KINDS.map((k) => {
                const selected = kind === k;
                return (
                  <Pressable
                    key={k}
                    testID={`log-modal-kind-${k}`}
                    accessibilityRole="button"
                    onPress={() => setKind(k)}
                    style={[
                      {
                        paddingHorizontal: 9,
                        paddingVertical: 4,
                        borderRadius: 4,
                        borderWidth: 1,
                        borderColor: selected ? c.accent : c.border,
                        backgroundColor: selected
                          ? withAlpha(c.accent, dark ? 0.22 : 0.12)
                          : c.surface2,
                      },
                      NO_OUTLINE_WEB,
                      WEB_CURSOR_POINTER,
                    ]}
                  >
                    <Text
                      style={{
                        color: selected ? c.foreground : c.foregroundMuted,
                        fontSize: smFont,
                      }}
                    >
                      {formatEntryKind(k, zh)}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          <View style={{ gap: 6 }}>
            <Text style={{ color: c.foregroundMuted, fontSize: smFont }}>
              {zh ? "进展摘要" : "Summary"}
            </Text>
            <TextInput
              testID="log-modal-title-input"
              value={title}
              onChangeText={setTitle}
              placeholder={zh ? "例如：完成本地持久化与跨月趋势图初版" : "e.g. Shipped durable store and trajectory chart"}
              placeholderTextColor={c.foregroundMuted}
              style={[inputStyle, NO_OUTLINE_WEB]}
            />
          </View>

          <View style={{ flexDirection: "row", gap: 10 }}>
            <View style={{ flex: 1, gap: 6 }}>
              <Text style={{ color: c.foregroundMuted, fontSize: smFont }}>
                {zh ? "更新进度（0–100%，可留空）" : "Updated progress (0–100%)"}
              </Text>
              <TextInput
                testID="log-modal-progress-input"
                value={progressText}
                onChangeText={setProgressText}
                placeholder="0–100"
                placeholderTextColor={c.foregroundMuted}
                keyboardType="numeric"
                style={[inputStyle, NO_OUTLINE_WEB]}
              />
            </View>
            <View style={{ flex: 1, gap: 6 }}>
              <Text style={{ color: c.foregroundMuted, fontSize: smFont }}>
                {zh ? "发生日期" : "Date"}
              </Text>
              <TextInput
                testID="log-modal-date-input"
                value={dateKey}
                onChangeText={setDateKey}
                placeholder="YYYY-MM-DD"
                placeholderTextColor={c.foregroundMuted}
                style={[inputStyle, NO_OUTLINE_WEB]}
              />
            </View>
          </View>

          <View style={{ flexDirection: "row", gap: 6, flexWrap: "wrap" }}>
            {PROGRESS_PRESETS.map((pct) => (
              <Pressable
                key={pct}
                accessibilityRole="button"
                onPress={() => setProgressText(String(pct))}
                style={[
                  {
                    paddingHorizontal: 8,
                    paddingVertical: 3,
                    borderRadius: 4,
                    borderWidth: 1,
                    borderColor: progressText === String(pct) ? c.accent : c.border,
                    backgroundColor: c.surface2,
                  },
                  NO_OUTLINE_WEB,
                  WEB_CURSOR_POINTER,
                ]}
              >
                <Text style={{ color: c.foregroundMuted, fontSize: smFont }}>{pct}%</Text>
              </Pressable>
            ))}
          </View>

          <View style={{ gap: 6 }}>
            <Text style={{ color: c.foregroundMuted, fontSize: smFont }}>
              {zh ? "手动调整月相（可选，默认随进度自动推导）" : "Phase override (optional)"}
            </Text>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
              {MOON_PHASES.map((ph) => {
                const selected = phaseOverride === ph;
                return (
                  <Pressable
                    key={ph}
                    accessibilityRole="button"
                    onPress={() => setPhaseOverride((prev) => (prev === ph ? "" : ph))}
                    style={[
                      {
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 5,
                        paddingHorizontal: 8,
                        paddingVertical: 4,
                        borderRadius: 4,
                        borderWidth: 1,
                        borderColor: selected ? c.accent : c.border,
                        backgroundColor: selected
                          ? withAlpha(c.accent, dark ? 0.22 : 0.12)
                          : c.surface2,
                      },
                      NO_OUTLINE_WEB,
                      WEB_CURSOR_POINTER,
                    ]}
                  >
                    <Icon
                      icon={PHASE_SVG_ICONS[ph]}
                      size={13}
                      color={selected ? c.accent : c.foregroundMuted}
                    />
                    <Text
                      style={{
                        color: selected ? c.foreground : c.foregroundMuted,
                        fontSize: smFont,
                      }}
                    >
                      {formatPhaseLabel(ph, zh, true)}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          <View style={{ gap: 6 }}>
            <Text style={{ color: c.foregroundMuted, fontSize: smFont }}>
              {zh ? "补充说明（可选）" : "Notes (optional)"}
            </Text>
            <TextInput
              testID="log-modal-detail-input"
              value={detail}
              onChangeText={setDetail}
              multiline
              numberOfLines={3}
              placeholder={zh ? "记录关键取舍、验证结论或下一步方向…" : "Key decisions, verification notes, or next steps..."}
              placeholderTextColor={c.foregroundMuted}
              style={[inputStyle, { minHeight: 70, textAlignVertical: "top" }, NO_OUTLINE_WEB]}
            />
          </View>

          {error ? (
            <Text style={{ color: c.statusDanger, fontSize: smFont }}>{error}</Text>
          ) : null}

          <View style={{ flexDirection: "row", gap: 10, paddingTop: 4 }}>
            <Pressable
              testID="log-modal-cancel"
              accessibilityRole="button"
              onPress={() => onOpenChange(false)}
              style={[
                {
                  flex: 1,
                  paddingVertical: 9,
                  borderRadius: 4,
                  borderWidth: 1,
                  borderColor: c.border,
                  backgroundColor: c.surface2,
                  alignItems: "center",
                  justifyContent: "center",
                },
                NO_OUTLINE_WEB,
                WEB_CURSOR_POINTER,
              ]}
            >
              <Text style={{ color: c.foreground, fontSize: baseFont }}>
                {zh ? "取消" : "Cancel"}
              </Text>
            </Pressable>
            <Pressable
              testID="log-modal-submit"
              accessibilityRole="button"
              disabled={saving}
              onPress={() => void handleSave()}
              style={[
                {
                  flex: 1,
                  paddingVertical: 9,
                  borderRadius: 4,
                  backgroundColor: c.accent,
                  alignItems: "center",
                  justifyContent: "center",
                  opacity: saving ? 0.6 : 1,
                },
                NO_OUTLINE_WEB,
                WEB_CURSOR_POINTER,
              ]}
            >
              <Text style={{ color: c.accentForeground, fontSize: baseFont, fontWeight: "600" }}>
                {saving ? (zh ? "保存中…" : "Saving...") : zh ? "保存记录" : "Save entry"}
              </Text>
            </Pressable>
          </View>
        </View>
      </Modal.Content>
    </Modal>
  );
}

export interface ProjectEditorModalProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly project: MoonProject | null;
  readonly theme: PluginTheme;
  readonly zh: boolean;
  readonly saving: boolean;
  readonly onSubmit: (payload: {
    id?: string;
    name: string;
    summary: string;
    phase: MoonPhase;
    progress: number;
    progressMode: MoonProgressMode;
    targetDate?: string | null;
    rootPath?: string | null;
  }) => Promise<void>;
}

export function ProjectEditorModal({
  open,
  onOpenChange,
  project,
  theme,
  zh,
  saving,
  onSubmit,
}: ProjectEditorModalProps) {
  const c = theme.colors;
  const dark = isDarkColor(c.surface0);
  const smFont = theme.fontSize?.sm ?? 12;
  const baseFont = theme.fontSize?.base ?? 14;

  const [name, setName] = useState("");
  const [summary, setSummary] = useState("");
  const [phase, setPhase] = useState<MoonPhase>("new_moon");
  const [progressText, setProgressText] = useState("0");
  const [progressMode, setProgressMode] = useState<MoonProgressMode>("manual");
  const [targetDate, setTargetDate] = useState("");
  const [rootPath, setRootPath] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setName(project?.name ?? "");
    setSummary(project?.summary ?? "");
    setPhase(project?.phase ?? "new_moon");
    setProgressText(String(project?.progress ?? 0));
    setProgressMode(project?.progressMode ?? "manual");
    setTargetDate(project?.targetDate ?? "");
    setRootPath(project?.rootPath ?? "");
    setError(null);
  }, [open, project]);

  const handleSave = async () => {
    if (!name.trim()) {
      setError(zh ? "请输入项目名称" : "Project name is required");
      return;
    }
    const parsedPct = Number(progressText.trim() || "0");
    if (!Number.isFinite(parsedPct) || parsedPct < 0 || parsedPct > 100) {
      setError(zh ? "进度请输入 0 到 100 的整数" : "Progress must be between 0 and 100");
      return;
    }
    const cleanTarget = targetDate.trim();
    if (cleanTarget && !/^\d{4}-\d{2}-\d{2}$/.test(cleanTarget)) {
      setError(zh ? "目标日期请使用 YYYY-MM-DD" : "Use YYYY-MM-DD for target date");
      return;
    }
    setError(null);
    try {
      await onSubmit({
        ...(project ? { id: project.id } : {}),
        name: name.trim(),
        summary: summary.trim(),
        phase,
        progress: clampProgress(parsedPct),
        progressMode,
        targetDate: cleanTarget || null,
        rootPath: rootPath.trim() || null,
      });
      onOpenChange(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const inputStyle = {
    borderWidth: 1,
    borderColor: c.border,
    borderRadius: 4,
    backgroundColor: c.surface0,
    color: c.foreground,
    fontSize: baseFont,
    paddingHorizontal: 10,
    paddingVertical: 8,
  };

  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title={project ? (zh ? "编辑项目" : "Edit Project") : zh ? "新建追踪项目" : "New Tracked Project"}
    >
      <Modal.Content>
        <View testID="moonphase-project-modal" style={{ gap: 14 }}>
          <View style={{ gap: 6 }}>
            <Text style={{ color: c.foregroundMuted, fontSize: smFont }}>
              {zh ? "项目名称" : "Project name"}
            </Text>
            <TextInput
              testID="project-modal-name-input"
              value={name}
              onChangeText={setName}
              placeholder={zh ? "例如：月相仪插件" : "e.g. Moonphase Plugin"}
              placeholderTextColor={c.foregroundMuted}
              style={[inputStyle, NO_OUTLINE_WEB]}
            />
          </View>

          <View style={{ gap: 6 }}>
            <Text style={{ color: c.foregroundMuted, fontSize: smFont }}>
              {zh ? "长期目标 / 简介" : "Long-term goal / summary"}
            </Text>
            <TextInput
              testID="project-modal-summary-input"
              value={summary}
              onChangeText={setSummary}
              placeholder={zh ? "一句话描述当前周期想达成的终态" : "One-line summary of this project's arc"}
              placeholderTextColor={c.foregroundMuted}
              style={[inputStyle, NO_OUTLINE_WEB]}
            />
          </View>

          <View style={{ gap: 6 }}>
            <Text style={{ color: c.foregroundMuted, fontSize: smFont }}>
              {zh ? "当前月相" : "Phase"}
            </Text>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
              {MOON_PHASES.map((ph) => {
                const selected = phase === ph;
                return (
                  <Pressable
                    key={ph}
                    accessibilityRole="button"
                    onPress={() => setPhase(ph)}
                    style={[
                      {
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 5,
                        paddingHorizontal: 9,
                        paddingVertical: 5,
                        borderRadius: 4,
                        borderWidth: 1,
                        borderColor: selected ? c.accent : c.border,
                        backgroundColor: selected
                          ? withAlpha(c.accent, dark ? 0.22 : 0.12)
                          : c.surface2,
                      },
                      NO_OUTLINE_WEB,
                      WEB_CURSOR_POINTER,
                    ]}
                  >
                    <Icon
                      icon={PHASE_SVG_ICONS[ph]}
                      size={13}
                      color={selected ? c.accent : c.foregroundMuted}
                    />
                    <Text
                      style={{
                        color: selected ? c.foreground : c.foregroundMuted,
                        fontSize: smFont,
                      }}
                    >
                      {formatPhaseLabel(ph, zh, true)}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          <View style={{ flexDirection: "row", gap: 10 }}>
            <View style={{ flex: 1, gap: 6 }}>
              <Text style={{ color: c.foregroundMuted, fontSize: smFont }}>
                {zh ? "当前进度 (%)" : "Progress (%)"}
              </Text>
              <TextInput
                testID="project-modal-progress-input"
                value={progressText}
                onChangeText={setProgressText}
                keyboardType="numeric"
                style={[inputStyle, NO_OUTLINE_WEB]}
              />
            </View>
            <View style={{ flex: 1, gap: 6 }}>
              <Text style={{ color: c.foregroundMuted, fontSize: smFont }}>
                {zh ? "目标日期（可选）" : "Target date (optional)"}
              </Text>
              <TextInput
                value={targetDate}
                onChangeText={setTargetDate}
                placeholder="YYYY-MM-DD"
                placeholderTextColor={c.foregroundMuted}
                style={[inputStyle, NO_OUTLINE_WEB]}
              />
            </View>
          </View>

          <View style={{ gap: 6 }}>
            <Text style={{ color: c.foregroundMuted, fontSize: smFont }}>
              {zh ? "进度驱动方式" : "Progress calculation"}
            </Text>
            <View style={{ flexDirection: "row", gap: 8 }}>
              {(["manual", "milestones"] as const).map((mode) => {
                const selected = progressMode === mode;
                return (
                  <Pressable
                    key={mode}
                    accessibilityRole="button"
                    onPress={() => setProgressMode(mode)}
                    style={[
                      {
                        flex: 1,
                        paddingVertical: 7,
                        paddingHorizontal: 10,
                        borderRadius: 4,
                        borderWidth: 1,
                        borderColor: selected ? c.accent : c.border,
                        backgroundColor: selected
                          ? withAlpha(c.accent, dark ? 0.22 : 0.12)
                          : c.surface2,
                        alignItems: "center",
                      },
                      NO_OUTLINE_WEB,
                      WEB_CURSOR_POINTER,
                    ]}
                  >
                    <Text
                      style={{
                        color: selected ? c.foreground : c.foregroundMuted,
                        fontSize: smFont,
                      }}
                    >
                      {mode === "milestones"
                        ? zh
                          ? "按里程碑自动计算"
                          : "Auto from milestones"
                        : zh
                          ? "手动标定百分比"
                          : "Manual percentage"}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          <View style={{ gap: 6 }}>
            <Text style={{ color: c.foregroundMuted, fontSize: smFont }}>
              {zh ? "关联本地目录（可选，用于自动匹配工作区）" : "Linked local path (optional)"}
            </Text>
            <TextInput
              value={rootPath}
              onChangeText={setRootPath}
              placeholder="C:\_MY_WORK\..."
              placeholderTextColor={c.foregroundMuted}
              style={[inputStyle, NO_OUTLINE_WEB]}
            />
          </View>

          {error ? (
            <Text style={{ color: c.statusDanger, fontSize: smFont }}>{error}</Text>
          ) : null}

          <View style={{ flexDirection: "row", gap: 10, paddingTop: 4 }}>
            <Pressable
              accessibilityRole="button"
              onPress={() => onOpenChange(false)}
              style={[
                {
                  flex: 1,
                  paddingVertical: 9,
                  borderRadius: 4,
                  borderWidth: 1,
                  borderColor: c.border,
                  backgroundColor: c.surface2,
                  alignItems: "center",
                },
                NO_OUTLINE_WEB,
                WEB_CURSOR_POINTER,
              ]}
            >
              <Text style={{ color: c.foreground, fontSize: baseFont }}>
                {zh ? "取消" : "Cancel"}
              </Text>
            </Pressable>
            <Pressable
              testID="project-modal-submit"
              accessibilityRole="button"
              disabled={saving}
              onPress={() => void handleSave()}
              style={[
                {
                  flex: 1,
                  paddingVertical: 9,
                  borderRadius: 4,
                  backgroundColor: c.accent,
                  alignItems: "center",
                  opacity: saving ? 0.6 : 1,
                },
                NO_OUTLINE_WEB,
                WEB_CURSOR_POINTER,
              ]}
            >
              <Text style={{ color: c.accentForeground, fontSize: baseFont, fontWeight: "600" }}>
                {saving ? (zh ? "保存中…" : "Saving...") : zh ? "保存项目" : "Save project"}
              </Text>
            </Pressable>
          </View>
        </View>
      </Modal.Content>
    </Modal>
  );
}

export interface BackupModalProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly horizon: MoonHorizon;
  readonly theme: PluginTheme;
  readonly zh: boolean;
  readonly onExport: (horizon: MoonHorizon) => Promise<{ exportedAt: string; json: string; markdown: string }>;
  readonly onImport: (json: string, mode: "merge" | "replace") => Promise<{
    importedProjects: number;
    importedEntries: number;
    importedMilestones: number;
  }>;
}

export function BackupModal({
  open,
  onOpenChange,
  horizon,
  theme,
  zh,
  onExport,
  onImport,
}: BackupModalProps) {
  const c = theme.colors;
  const toast = useToast();
  const smFont = theme.fontSize?.sm ?? 12;
  const baseFont = theme.fontSize?.base ?? 14;
  const [importText, setImportText] = useState("");
  const [importMode, setImportMode] = useState<"merge" | "replace">("merge");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleExport = async (format: "markdown" | "json") => {
    setBusy(true);
    setError(null);
    try {
      const data = await onExport(horizon);
      const stamp = toDateKey(data.exportedAt);
      const content = format === "markdown" ? data.markdown : data.json;
      const filename =
        format === "markdown"
          ? `moonphase-review-${horizon}-${stamp}.md`
          : `moonphase-backup-${stamp}.json`;
      const downloaded = downloadWebTextFile(
        filename,
        content,
        format === "markdown" ? "text/markdown;charset=utf-8" : "application/json;charset=utf-8",
      );
      if (downloaded) {
        toast.show(zh ? `已导出 ${filename}` : `Exported ${filename}`, { variant: "success" });
      } else {
        await copyText(content);
        toast.show(zh ? "已复制导出内容到剪贴板" : "Copied export content to clipboard", {
          variant: "success",
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleImport = async () => {
    if (!importText.trim()) {
      setError(zh ? "请先粘贴 JSON 备份内容" : "Paste JSON backup content first");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await onImport(importText.trim(), importMode);
      toast.show(
        zh
          ? `导入完成：${res.importedProjects} 个项目，${res.importedEntries} 条记录`
          : `Imported ${res.importedProjects} projects, ${res.importedEntries} entries`,
        { variant: "success" },
      );
      setImportText("");
      onOpenChange(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title={zh ? "复盘导出与数据备份" : "Review Export & Backup"}
    >
      <Modal.Content>
        <View testID="moonphase-backup-modal" style={{ gap: 16 }}>
          <View style={{ gap: 8 }}>
            <Text style={{ color: c.foreground, fontSize: baseFont, fontWeight: "600" }}>
              {zh ? "导出当前账本" : "Export"}
            </Text>
            <View style={{ flexDirection: "row", gap: 10 }}>
              <Pressable
                accessibilityRole="button"
                disabled={busy}
                onPress={() => void handleExport("markdown")}
                style={[
                  {
                    flex: 1,
                    flexDirection: "row",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 6,
                    paddingVertical: 9,
                    borderRadius: 4,
                    borderWidth: 1,
                    borderColor: c.border,
                    backgroundColor: c.surface2,
                  },
                  NO_OUTLINE_WEB,
                  WEB_CURSOR_POINTER,
                ]}
              >
                <Icon name="FileText" size={14} color={c.foreground} />
                <Text style={{ color: c.foreground, fontSize: smFont }}>
                  {zh ? "Markdown 复盘" : "Markdown Review"}
                </Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                disabled={busy}
                onPress={() => void handleExport("json")}
                style={[
                  {
                    flex: 1,
                    flexDirection: "row",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 6,
                    paddingVertical: 9,
                    borderRadius: 4,
                    borderWidth: 1,
                    borderColor: c.border,
                    backgroundColor: c.surface2,
                  },
                  NO_OUTLINE_WEB,
                  WEB_CURSOR_POINTER,
                ]}
              >
                <Icon name="Download" size={14} color={c.foreground} />
                <Text style={{ color: c.foreground, fontSize: smFont }}>
                  {zh ? "JSON 备份" : "JSON Backup"}
                </Text>
              </Pressable>
            </View>
          </View>

          <View
            style={{
              gap: 8,
              paddingTop: 12,
              borderTopWidth: 1,
              borderTopColor: c.border,
            }}
          >
            <Text style={{ color: c.foreground, fontSize: baseFont, fontWeight: "600" }}>
              {zh ? "从 JSON 导入" : "Import JSON"}
            </Text>
            <View style={{ flexDirection: "row", gap: 8 }}>
              {(["merge", "replace"] as const).map((m) => (
                <Pressable
                  key={m}
                  accessibilityRole="button"
                  onPress={() => setImportMode(m)}
                  style={[
                    {
                      flex: 1,
                      paddingVertical: 6,
                      borderRadius: 4,
                      borderWidth: 1,
                      borderColor: importMode === m ? c.accent : c.border,
                      backgroundColor: c.surface2,
                      alignItems: "center",
                    },
                    NO_OUTLINE_WEB,
                    WEB_CURSOR_POINTER,
                  ]}
                >
                  <Text
                    style={{
                      color: importMode === m ? c.foreground : c.foregroundMuted,
                      fontSize: smFont,
                    }}
                  >
                    {m === "merge"
                      ? zh
                        ? "按项目合并（推荐）"
                        : "Merge by ID"
                      : zh
                        ? "完整覆盖"
                        : "Replace all"}
                  </Text>
                </Pressable>
              ))}
            </View>
            <TextInput
              value={importText}
              onChangeText={setImportText}
              multiline
              numberOfLines={4}
              placeholder={zh ? "粘贴 moonphase-backup-*.json 内容…" : "Paste moonphase-backup-*.json content..."}
              placeholderTextColor={c.foregroundMuted}
              style={[
                {
                  borderWidth: 1,
                  borderColor: c.border,
                  borderRadius: 4,
                  backgroundColor: c.surface0,
                  color: c.foreground,
                  fontSize: smFont,
                  padding: 10,
                  minHeight: 88,
                  textAlignVertical: "top",
                },
                NO_OUTLINE_WEB,
              ]}
            />
            {error ? <Text style={{ color: c.statusDanger, fontSize: smFont }}>{error}</Text> : null}
            <View style={{ flexDirection: "row", gap: 10 }}>
              <Pressable
                accessibilityRole="button"
                onPress={() => onOpenChange(false)}
                style={[
                  {
                    flex: 1,
                    paddingVertical: 9,
                    borderRadius: 4,
                    borderWidth: 1,
                    borderColor: c.border,
                    backgroundColor: c.surface2,
                    alignItems: "center",
                  },
                  NO_OUTLINE_WEB,
                  WEB_CURSOR_POINTER,
                ]}
              >
                <Text style={{ color: c.foreground, fontSize: baseFont }}>
                  {zh ? "关闭" : "Close"}
                </Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                disabled={busy}
                onPress={() => void handleImport()}
                style={[
                  {
                    flex: 1,
                    paddingVertical: 9,
                    borderRadius: 4,
                    backgroundColor: c.accent,
                    alignItems: "center",
                    opacity: busy ? 0.6 : 1,
                  },
                  NO_OUTLINE_WEB,
                  WEB_CURSOR_POINTER,
                ]}
              >
                <Text style={{ color: c.accentForeground, fontSize: baseFont, fontWeight: "600" }}>
                  {zh ? "执行导入" : "Import"}
                </Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal.Content>
    </Modal>
  );
}

export interface EditEntryModalProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly entry: MoonProgressEntry | null;
  readonly proposal: MoonProposal | null;
  readonly theme: PluginTheme;
  readonly zh: boolean;
  readonly saving: boolean;
  readonly onSaveEntry: (payload: {
    entryId: string;
    title: string;
    detail?: string | null;
    kind: MoonEntryKind;
    progressAfter?: number | null;
    occurredAt?: string;
  }) => Promise<void>;
  readonly onAcceptProposal: (payload: {
    proposalId: string;
    title: string;
    detail?: string;
    kind: MoonEntryKind;
    progressAfter?: number;
  }) => Promise<void>;
}

export function EditEntryModal({
  open,
  onOpenChange,
  entry,
  proposal,
  theme,
  zh,
  saving,
  onSaveEntry,
  onAcceptProposal,
}: EditEntryModalProps) {
  const c = theme.colors;
  const dark = isDarkColor(c.surface0);
  const smFont = theme.fontSize?.sm ?? 12;
  const baseFont = theme.fontSize?.base ?? 14;

  const [kind, setKind] = useState<MoonEntryKind>("checkpoint");
  const [title, setTitle] = useState("");
  const [detail, setDetail] = useState("");
  const [progressText, setProgressText] = useState("");
  const [dateKey, setDateKey] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    if (entry) {
      setKind(entry.kind);
      setTitle(entry.title);
      setDetail(entry.detail ?? "");
      setProgressText(entry.progressAfter !== undefined ? String(entry.progressAfter) : "");
      setDateKey(toDateKey(entry.occurredAt));
    } else if (proposal) {
      setKind(proposal.kind);
      setTitle(proposal.title);
      setDetail(proposal.detail ?? "");
      setProgressText(proposal.suggestedProgress !== undefined ? String(proposal.suggestedProgress) : "");
      setDateKey(toDateKey(proposal.occurredAt));
    }
    setError(null);
  }, [open, entry, proposal]);

  const handleSubmit = async () => {
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setError(zh ? "进展摘要不能为空" : "Summary is required");
      return;
    }
    let progressValue: number | undefined;
    if (progressText.trim() !== "") {
      const n = Number(progressText.trim());
      if (!Number.isFinite(n) || n < 0 || n > 100) {
        setError(zh ? "进度请输入 0 到 100 的整数" : "Progress must be 0-100");
        return;
      }
      progressValue = clampProgress(n);
    }
    if (dateKey.trim() && !/^\d{4}-\d{2}-\d{2}$/.test(dateKey.trim())) {
      setError(zh ? "日期格式请使用 YYYY-MM-DD" : "Use YYYY-MM-DD");
      return;
    }
    setError(null);
    try {
      if (entry) {
        await onSaveEntry({
          entryId: entry.id,
          title: cleanTitle,
          detail: detail.trim() || null,
          kind,
          progressAfter: progressValue !== undefined ? progressValue : null,
          ...(dateKey.trim() ? { occurredAt: `${dateKey.trim()}T12:00:00.000Z` } : {}),
        });
      } else if (proposal) {
        await onAcceptProposal({
          proposalId: proposal.id,
          title: cleanTitle,
          ...(detail.trim() ? { detail: detail.trim() } : {}),
          kind,
          ...(progressValue !== undefined ? { progressAfter: progressValue } : {}),
        });
      }
      onOpenChange(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const inputStyle = {
    borderWidth: 1,
    borderColor: c.border,
    borderRadius: 4,
    backgroundColor: c.surface0,
    color: c.foreground,
    fontSize: baseFont,
    paddingHorizontal: 10,
    paddingVertical: 8,
  };

  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title={
        proposal
          ? zh
            ? "调整并采纳进展提议"
            : "Review & Accept Proposal"
          : zh
            ? "修正进展记录"
            : "Edit Progress Entry"
      }
    >
      <Modal.Content>
        <View testID="moonphase-edit-entry-modal" style={{ gap: 14 }}>
          <View style={{ gap: 6 }}>
            <Text style={{ color: c.foregroundMuted, fontSize: smFont }}>
              {zh ? "记录类型" : "Entry type"}
            </Text>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
              {MOON_ENTRY_KINDS.map((k) => {
                const selected = kind === k;
                return (
                  <Pressable
                    key={k}
                    accessibilityRole="button"
                    onPress={() => setKind(k)}
                    style={[
                      {
                        paddingHorizontal: 9,
                        paddingVertical: 4,
                        borderRadius: 4,
                        borderWidth: 1,
                        borderColor: selected ? c.accent : c.border,
                        backgroundColor: selected
                          ? withAlpha(c.accent, dark ? 0.22 : 0.12)
                          : c.surface2,
                      },
                      NO_OUTLINE_WEB,
                      WEB_CURSOR_POINTER,
                    ]}
                  >
                    <Text style={{ color: selected ? c.foreground : c.foregroundMuted, fontSize: smFont }}>
                      {formatEntryKind(k, zh)}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          <View style={{ gap: 6 }}>
            <Text style={{ color: c.foregroundMuted, fontSize: smFont }}>
              {zh ? "进展摘要" : "Summary"}
            </Text>
            <TextInput
              testID="edit-entry-title-input"
              value={title}
              onChangeText={setTitle}
              style={[inputStyle, NO_OUTLINE_WEB]}
            />
          </View>

          <View style={{ flexDirection: "row", gap: 10 }}>
            <View style={{ flex: 1, gap: 6 }}>
              <Text style={{ color: c.foregroundMuted, fontSize: smFont }}>
                {zh ? "更新进度（0–100%，可留空）" : "Progress (0–100%)"}
              </Text>
              <TextInput
                testID="edit-entry-progress-input"
                value={progressText}
                onChangeText={setProgressText}
                placeholder="0–100"
                placeholderTextColor={c.foregroundMuted}
                keyboardType="numeric"
                style={[inputStyle, NO_OUTLINE_WEB]}
              />
            </View>
            {entry ? (
              <View style={{ flex: 1, gap: 6 }}>
                <Text style={{ color: c.foregroundMuted, fontSize: smFont }}>
                  {zh ? "发生日期" : "Date"}
                </Text>
                <TextInput
                  value={dateKey}
                  onChangeText={setDateKey}
                  placeholder="YYYY-MM-DD"
                  placeholderTextColor={c.foregroundMuted}
                  style={[inputStyle, NO_OUTLINE_WEB]}
                />
              </View>
            ) : null}
          </View>

          <View style={{ gap: 6 }}>
            <Text style={{ color: c.foregroundMuted, fontSize: smFont }}>
              {zh ? "补充说明" : "Details"}
            </Text>
            <TextInput
              value={detail}
              onChangeText={setDetail}
              multiline
              numberOfLines={3}
              style={[inputStyle, { minHeight: 70, textAlignVertical: "top" }, NO_OUTLINE_WEB]}
            />
          </View>

          {error ? <Text style={{ color: c.statusDanger, fontSize: smFont }}>{error}</Text> : null}

          <View style={{ flexDirection: "row", gap: 10, paddingTop: 4 }}>
            <Pressable
              accessibilityRole="button"
              onPress={() => onOpenChange(false)}
              style={[
                {
                  flex: 1,
                  paddingVertical: 9,
                  borderRadius: 4,
                  borderWidth: 1,
                  borderColor: c.border,
                  backgroundColor: c.surface2,
                  alignItems: "center",
                },
                NO_OUTLINE_WEB,
                WEB_CURSOR_POINTER,
              ]}
            >
              <Text style={{ color: c.foreground, fontSize: baseFont }}>
                {zh ? "取消" : "Cancel"}
              </Text>
            </Pressable>
            <Pressable
              testID="edit-entry-submit"
              accessibilityRole="button"
              disabled={saving}
              onPress={() => void handleSubmit()}
              style={[
                {
                  flex: 1,
                  paddingVertical: 9,
                  borderRadius: 4,
                  backgroundColor: c.accent,
                  alignItems: "center",
                  opacity: saving ? 0.6 : 1,
                },
                NO_OUTLINE_WEB,
                WEB_CURSOR_POINTER,
              ]}
            >
              <Text style={{ color: c.accentForeground, fontSize: baseFont, fontWeight: "600" }}>
                {proposal
                  ? zh
                    ? "确认采纳"
                    : "Accept"
                  : zh
                    ? "保存修改"
                    : "Save"}
              </Text>
            </Pressable>
          </View>
        </View>
      </Modal.Content>
    </Modal>
  );
}

export interface OverflowMenuItem {
  readonly id: string;
  readonly label: string;
  readonly icon: string;
  readonly danger?: boolean;
  readonly onPress: () => void;
}

export interface OverflowMenuModalProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly title: string;
  readonly items: readonly OverflowMenuItem[];
  readonly theme: PluginTheme;
}

export function OverflowMenuModal({
  open,
  onOpenChange,
  title,
  items,
  theme,
}: OverflowMenuModalProps) {
  const c = theme.colors;
  const baseFont = theme.fontSize?.base ?? 14;
  return (
    <Modal open={open} onOpenChange={onOpenChange} title={title}>
      <Modal.Content>
        <View testID="moonphase-overflow-menu" style={{ gap: 6 }}>
          {items.map((item) => (
            <Pressable
              key={item.id}
              testID={`overflow-item-${item.id}`}
              accessibilityRole="button"
              onPress={() => {
                onOpenChange(false);
                item.onPress();
              }}
              style={[
                {
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 10,
                  paddingHorizontal: 12,
                  paddingVertical: 10,
                  borderRadius: 4,
                  borderWidth: 1,
                  borderColor: c.border,
                  backgroundColor: c.surface1,
                },
                NO_OUTLINE_WEB,
                WEB_CURSOR_POINTER,
              ]}
            >
              <Icon
                name={item.icon}
                size={15}
                color={item.danger ? c.statusDanger : c.foregroundMuted}
              />
              <Text
                style={{
                  color: item.danger ? c.statusDanger : c.foreground,
                  fontSize: baseFont,
                }}
              >
                {item.label}
              </Text>
            </Pressable>
          ))}
        </View>
      </Modal.Content>
    </Modal>
  );
}
