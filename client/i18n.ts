import { defineTranslations } from "@getpaseo/plugin/client";

export const moonphaseMessages = defineTranslations({
  resources: {
    en: {
      plugin: {
        title: "Moonphase",
        panelTitle: "Project progress",
        rowBadgeTitle: "Project progress",
        openOverviewCmd: "Open Moonphase",
        openPanelCmd: "View project progress",
      },
    },
    "zh-CN": {
      plugin: {
        title: "月相仪",
        panelTitle: "项目进度",
        rowBadgeTitle: "项目进度",
        openOverviewCmd: "打开月相仪",
        openPanelCmd: "查看项目进度",
      },
    },
  },
});

export function isZhLocale(locale: string | undefined): boolean {
  return !locale || locale.toLowerCase().startsWith("zh");
}
