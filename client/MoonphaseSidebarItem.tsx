import type { PluginSidebarItemProps } from "@getpaseo/plugin/client";
import { SidebarRow } from "@getpaseo/plugin/client/ui";
import { MOONPHASE_SVG_ICON } from "./icons";

export function MoonphaseSidebarItem({ currentScreen, openScreen }: PluginSidebarItemProps) {
  return (
    <SidebarRow
      icon={MOONPHASE_SVG_ICON}
      active={currentScreen?.screenId === "moonphase"}
      onPress={() => openScreen({ screenId: "moonphase" })}
    />
  );
}
