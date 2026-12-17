import type { PluginSidebarItemProps } from "@getpaseo/plugin/client";
import { SidebarRow } from "@getpaseo/plugin/client/ui";
import { useMemo } from "react";
import { StyleSheet, Text, View } from "react-native";
import { isProjectStagnant } from "../shared/moonphase";
import { MOONPHASE_SVG_ICON } from "./icons";
import { useMoonphaseSettingsValues, useMoonphaseState } from "./store";

export function MoonphaseSidebarItem({
  theme,
  host,
  currentScreen,
  openScreen,
}: PluginSidebarItemProps) {
  const settings = useMoonphaseSettingsValues();
  const stateQuery = useMoonphaseState(host.id, false);

  const stagnantCount = useMemo(() => {
    const list = stateQuery.data?.projects ?? [];
    const nowMs = Date.now();
    return list.filter((p) => isProjectStagnant(p, settings.stagnantDays, nowMs)).length;
  }, [stateQuery.data?.projects, settings.stagnantDays]);

  return (
    <SidebarRow
      icon={MOONPHASE_SVG_ICON}
      active={currentScreen?.screenId === "moonphase"}
      onPress={() => openScreen({ screenId: "moonphase" })}
      trailing={
        stagnantCount > 0 ? (
          <View
            style={[
              styles.badge,
              {
                backgroundColor: theme.colors.surface2,
                borderColor: theme.colors.border,
              },
            ]}
          >
            <Text style={[styles.badgeText, { color: theme.colors.statusWarning }]}>
              {stagnantCount > 99 ? "99+" : String(stagnantCount)}
            </Text>
          </View>
        ) : undefined
      }
    />
  );
}

const styles = StyleSheet.create({
  badge: {
    minWidth: 18,
    height: 18,
    paddingHorizontal: 5,
    borderRadius: 4,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  badgeText: {
    fontSize: 11,
    fontWeight: "600",
  },
});
