/// <reference types="node" />
import type { PluginNotifications } from "@getpaseo/plugin/server";
import type { MoonSettings } from "../shared/contracts";
import { computeDaysSinceLastProgress, DAY_MS, isProjectStagnant, parseIsoMs } from "../shared/moonphase";
import { syncProjectSignals } from "./signal-sync";
import { errorText, type MoonphaseStore } from "./store";

const REMINDER_COOLDOWN_DAYS = 7;

export interface SchedulerOptions {
  readonly store: MoonphaseStore;
  readonly getSettings: () => MoonSettings;
  readonly refreshProjects?: () => Promise<void>;
  readonly notifications?: PluginNotifications;
  readonly now?: () => Date;
}

export class MoonphaseScheduler {
  private timer: ReturnType<typeof setInterval> | null = null;
  private running = false;
  private currentIntervalMs = 0;

  constructor(private readonly options: SchedulerOptions) {}

  configure(intervalMinutes: number): void {
    const targetMs = intervalMinutes > 0 ? Math.max(5, intervalMinutes) * 60_000 : 0;
    if (targetMs === this.currentIntervalMs) return;
    this.stop();
    this.currentIntervalMs = targetMs;
    if (targetMs <= 0) return;
    this.timer = setInterval(() => {
      void this.runOnce().catch((err) =>
        console.warn("[paseo-moonphase] scheduled sync failed:", errorText(err)),
      );
    }, targetMs);
    this.timer.unref?.();
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    this.currentIntervalMs = 0;
  }

  async runOnce(): Promise<{
    syncedProjects: number;
    remindedProjects: readonly string[];
    notificationStatus?: string;
  }> {
    if (this.running) {
      return { syncedProjects: 0, remindedProjects: [] };
    }
    this.running = true;
    try {
      const settings = this.options.getSettings();
      if (settings.autoSyncProjects) {
        try {
          await this.options.refreshProjects?.();
        } catch (err) {
          console.warn("[paseo-moonphase] discovery skipped:", errorText(err));
        }
      }
      let syncedProjects = 0;
      if (settings.autoSyncGit || settings.autoSyncStarcode) {
        const res = await syncProjectSignals(this.options.store, {
          includeGit: settings.autoSyncGit,
          includeStarcode: settings.autoSyncStarcode,
        });
        syncedProjects = res.projectsScanned;
      }

      const remindedProjects: string[] = [];
      let notificationStatus: string | undefined;

      if (settings.enableStagnantReminders && this.options.notifications) {
        const nowMs = (this.options.now ?? (() => new Date()))().getTime();
        const snap = this.options.store.snapshot();
        const cooldownMs = REMINDER_COOLDOWN_DAYS * DAY_MS;

        const due = snap.projects.filter((p) => {
          if (!p.tracked || !isProjectStagnant(p, settings.stagnantDays, nowMs)) return false;
          const lastReminded = parseIsoMs(snap.lastRemindedAtByProject[p.id]);
          return lastReminded === null || nowMs - lastReminded >= cooldownMs;
        });

        if (due.length > 0) {
          const names = due
            .slice(0, 3)
            .map((p) => `${p.name}（${computeDaysSinceLastProgress(p, nowMs)}天）`)
            .join("、");
          const suffix = due.length > 3 ? ` 等 ${due.length} 个项目` : "";
          const sendRes = await this.options.notifications.send({
            title: "月相仪 · 长期进度回看提醒",
            body: `${names}${suffix}已超过 ${settings.stagnantDays} 天没有新进展。`,
            key: `moonphase-stagnant-${due.map((p) => p.id).sort().join(",")}`,
            open: { type: "screen", screenId: "moonphase" },
          });
          notificationStatus = sendRes.status;
          if (
            sendRes.status === "sent" ||
            sendRes.status === "deduplicated" ||
            sendRes.status === "suppressed"
          ) {
            const ids = due.map((p) => p.id);
            this.options.store.markReminderSent(ids);
            remindedProjects.push(...ids);
          }
        }
      }

      return { syncedProjects, remindedProjects, notificationStatus };
    } finally {
      this.running = false;
    }
  }
}
