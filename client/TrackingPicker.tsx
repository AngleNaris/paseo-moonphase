import { useRpc } from "@getpaseo/plugin/client";
import { Icon, Loading, ScrollView } from "@getpaseo/plugin/client/ui";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Text, View } from "react-native";
import {
  setTrackingRpc,
  syncPaseoProjectsRpc,
  type MoonStateSnapshot,
} from "../shared/contracts";
import { MOONPHASE_SVG_ICON, PHASE_SVG_ICONS } from "./icons";
import { Action, type Colors, type FontSizes, ink, Notice, Search, typeScale } from "./ProjectReadout";
import { moonphaseStateQueryKey } from "./store";
import { isDarkColor, TABULAR_NUMS, webScrollbarStyle, withAlpha } from "./web";

export function TrackingPicker({
  hostId,
  state,
  c,
  f,
  zh,
  compact = false,
  close,
}: {
  hostId: string;
  state: MoonStateSnapshot;
  c: Colors;
  f?: FontSizes;
  zh: boolean;
  compact?: boolean;
  close: () => void;
}) {
  const cache = useQueryClient();
  const refreshProjects = useRpc(syncPaseoProjectsRpc);
  const [sync] = useState(() => refreshProjects);
  const track = useRpc(setTrackingRpc);
  const [changes, edit] = useState(new Map<string, boolean>());
  const [filter, search] = useState("");
  const [refresh, setRefresh] = useState<"loading" | "ready" | "failed">("loading");
  const [save, setSave] = useState<"idle" | "saving" | "failed">("idle");
  const busy = save === "saving";
  const dark = isDarkColor(c.surface0);
  const t = typeScale(f);
  const accent = ink("active", c);
  const scrollStyle = webScrollbarStyle(withAlpha(c.border, dark ? 0.9 : 0.78));

  const projects = state.projects
    .filter((p) => !p.archived)
    .sort((a, b) => Number(b.tracked) - Number(a.tracked) || a.name.localeCompare(b.name));
  const selected = projects.filter((p) => changes.get(p.id) ?? p.tracked).length;
  const needle = filter.trim().toLowerCase();
  const matches = projects.filter((p) =>
    [p.name, p.rootPath, p.paseoProjectId].some((v) => v?.toLowerCase().includes(needle)),
  );

  useEffect(() => {
    let current = true;
    void sync({ includeSignals: false })
      .then(({ state: fresh }) => {
        if (!current) return;
        cache.setQueryData<MoonStateSnapshot>(moonphaseStateQueryKey(hostId), (old) =>
          old && old.seq > fresh.seq ? old : fresh,
        );
        setRefresh("ready");
      })
      .catch(() => {
        if (current) setRefresh("failed");
      });
    return () => {
      current = false;
    };
  }, [cache, hostId, sync]);

  async function submit() {
    setSave("saving");
    try {
      const next = await track({
        changes: Array.from(changes, ([projectId, tracked]) => ({ projectId, tracked })),
      });
      cache.setQueryData<MoonStateSnapshot>(moonphaseStateQueryKey(hostId), (old) =>
        old && old.seq > next.seq ? old : next,
      );
      close();
    } catch {
      setSave("failed");
    }
  }

  return (
    <View
      style={{
        flex: 1,
        width: "100%",
        maxWidth: 760,
        alignSelf: "center",
        paddingHorizontal: compact ? 12 : 20,
        paddingTop: compact ? 12 : 16,
        paddingBottom: 14,
        gap: 10,
      }}
    >
      <View
        style={{
          gap: 4,
          paddingBottom: 10,
          borderBottomWidth: 1,
          borderBottomColor: c.border,
        }}
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <View
            testID="manage-brand-icon"
            style={{ width: 20, height: 20, alignItems: "center", justifyContent: "center", flexShrink: 0 }}
          >
            <Icon icon={MOONPHASE_SVG_ICON} size={20} color={accent} />
          </View>
          <Text
            testID="manage-title"
            style={{ flex: 1, fontSize: t.lg + 1, fontWeight: "600", color: c.foreground }}
          >
            {zh ? "管理项目" : "Manage projects"}
          </Text>
          <View
            style={{
              paddingHorizontal: 8,
              paddingVertical: 2,
              borderRadius: 4,
              borderWidth: 1,
              borderColor: withAlpha(accent, dark ? 0.28 : 0.2),
              backgroundColor: withAlpha(accent, dark ? 0.12 : 0.07),
            }}
          >
            <Text style={[TABULAR_NUMS, { fontSize: t.sm, fontWeight: "600", color: accent }]}>
              {zh ? `已选 ${selected} 个` : `${selected} selected`}
            </Text>
          </View>
        </View>
        <Text style={{ fontSize: t.sm + 0.5, color: c.foregroundMuted, lineHeight: 18 }}>
          {zh
            ? "取消跟踪后，已有记录仍会保留。"
            : "Only selected projects receive automatic updates. Stopping tracking preserves history."}
        </Text>
      </View>

      <Search
        c={c}
        zh={zh}
        tall
        label={zh ? "按名称或路径查找" : "Search by name or path"}
        value={filter}
        change={search}
      />

      {refresh === "failed" && (
        <Notice
          c={c}
          tone={c.statusWarning}
          text={
            zh
              ? "未能刷新项目，当前显示上次的列表。"
              : "Could not refresh. Showing saved projects."
          }
        />
      )}

      <ScrollView
        style={[{ flex: 1 }, scrollStyle]}
        contentContainerStyle={{ gap: 4, paddingBottom: 4 }}
      >
        {!matches.length &&
          (refresh === "loading" ? (
            <Loading />
          ) : (
            <View
              style={{
                paddingVertical: 22,
                paddingHorizontal: 12,
                borderRadius: 6,
                borderWidth: 1,
                borderColor: withAlpha(c.border, 0.7),
                backgroundColor: withAlpha(c.surface1, 0.45),
                alignItems: "center",
              }}
            >
              <Text style={{ fontSize: t.base - 1, color: c.foregroundMuted }}>
                {needle
                  ? zh
                    ? "没有匹配的项目"
                    : "No matches"
                  : zh
                    ? "还没有可选项目"
                    : "No available projects"}
              </Text>
            </View>
          ))}
        {matches.map((p) => {
          const checked = changes.get(p.id) ?? p.tracked;
          const hasHistory = Boolean(p.lastProgressAt || p.progress > 0);
          return (
            <Action
              key={p.id}
              c={c}
              variant="card"
              selected={checked}
              accessibilityRole="checkbox"
              accessibilityState={{ checked }}
              disabled={busy}
              testID={"choice-" + p.id}
              onPress={() => {
                const draft = new Map(changes);
                if (checked !== p.tracked) draft.delete(p.id);
                else draft.set(p.id, !checked);
                edit(draft);
              }}
              style={{
                flexDirection: "row",
                alignItems: "center",
                paddingHorizontal: 11,
                paddingVertical: 8,
                gap: 10,
              }}
            >
              <Icon
                name={checked ? "CircleCheck" : "Circle"}
                color={checked ? accent : withAlpha(c.foregroundMuted, 0.65)}
                size={16}
              />
              <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                <Text
                  numberOfLines={1}
                  style={{ color: c.foreground, fontWeight: "600", fontSize: t.base - 0.5, lineHeight: 18 }}
                >
                  {p.name}
                </Text>
                <Text
                  numberOfLines={1}
                  ellipsizeMode="middle"
                  style={{ color: c.foregroundMuted, fontSize: t.xs, lineHeight: 15 }}
                >
                  {p.rootPath || p.summary || (zh ? "本地项目" : "Local project")}
                </Text>
              </View>
              <View style={{ width: 16, height: 16, alignItems: "center", justifyContent: "center" }}>
                {hasHistory && (
                  <Icon
                    icon={PHASE_SVG_ICONS[p.phase]}
                    size={14}
                    color={checked ? accent : withAlpha(c.foregroundMuted, 0.55)}
                  />
                )}
              </View>
            </Action>
          );
        })}
      </ScrollView>

      {save === "failed" && (
        <Notice
          c={c}
          tone={c.statusDanger}
          text={zh ? "未能保存，请重试。" : "Could not save. Try again."}
        />
      )}

      <View
        style={{
          flexDirection: "row",
          gap: 10,
          paddingTop: 10,
          borderTopWidth: 1,
          borderTopColor: c.border,
        }}
      >
        <Action
          c={c}
          variant="surface"
          disabled={busy}
          onPress={close}
          style={{
            flex: 1,
            minWidth: 0,
            alignItems: "center",
            justifyContent: "center",
            paddingVertical: 9,
            paddingHorizontal: 12,
          }}
        >
          <Text style={{ color: c.foreground, fontSize: t.base - 0.5, fontWeight: "500" }}>
            {zh ? "取消" : "Cancel"}
          </Text>
        </Action>
        <Action
          c={c}
          variant="primary"
          disabled={busy || !changes.size}
          onPress={submit}
          style={{
            flex: 1,
            minWidth: 0,
            flexDirection: "row",
            gap: 6,
            alignItems: "center",
            justifyContent: "center",
            paddingVertical: 9,
            paddingHorizontal: 12,
          }}
        >
          {!busy && <Icon name="Check" size={14} color={c.accentForeground} />}
          <Text style={{ color: c.accentForeground, fontSize: t.base - 0.5, fontWeight: "600" }}>
            {busy ? (zh ? "保存中…" : "Saving…") : zh ? "保存选择" : "Save selection"}
          </Text>
        </Action>
      </View>
    </View>
  );
}
