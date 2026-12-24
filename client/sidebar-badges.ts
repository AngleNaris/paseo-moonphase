import { settingsRpc } from "@getpaseo/plugin";
import type { PluginClientContext } from "@getpaseo/plugin/client";
import type { WorkspaceRowBadgeProps } from "@getpaseo/plugin/client/ui";
import { getMoonphaseStateRpc, moonphaseSettings, type MoonProject, type MoonStateSnapshot } from "../shared/contracts";
import { PHASE_SVG_ICONS } from "./icons";
import { groups, projectProgress, workspaceProject } from "./progress";
import { subscribeMoonphaseBus } from "./store";

export function projectBadge(state: MoonStateSnapshot, project: MoonProject, zh: boolean): WorkspaceRowBadgeProps | null {
  const { phase, status, percent } = projectProgress(state, project);
  if (status === "unknown") return null;
  const label = status === "active" ? percent + "%" : groups[status][zh ? 0 : 1];
  return {
    icon: PHASE_SVG_ICONS[phase], label,
    tone: status === "done" ? "success" : status === "blocked" ? "warning" : "muted",
    accessibilityLabel: (zh ? "项目进度 " : "Project progress ") + label,
  };
}

// Custom sidebar views lack Paseo's built-in badge slot. Share only the presentation,
// never the ledger, settings, or plugin client. One lazy reader per installation.
type Listener = () => void;
type Lookup = (workspace: Parameters<typeof workspaceProject>[1], zh: boolean) => WorkspaceRowBadgeProps | null;
type Provider = { subscribe(listener: Listener): Listener; lookup: Lookup | null };
const key = Symbol.for("paseo-moonphase.sidebar.v1");
const scope = globalThis as typeof globalThis & {
  [key]?: { hosts: Map<string, Provider>; listeners: Set<Listener> };
};

function createLookup(state: MoonStateSnapshot): Lookup {
  const cache = new Map<string, WorkspaceRowBadgeProps | null>();
  return (workspace, zh) => {
    const project = workspaceProject(state.projects, workspace);
    if (!project) return null;
    const id = project.id + (zh ? "/zh" : "/en");
    if (!cache.has(id)) cache.set(id, projectBadge(state, project, zh));
    return cache.get(id) ?? null;
  };
}

export function registerSidebarBadges(hostId: string, client: PluginClientContext) {
  const registry = scope[key] ??= { hosts: new Map(), listeners: new Set<Listener>() };
  const listeners = new Set<Listener>();
  let stop: Listener | undefined;
  function start() {
    let active = true;
    let pending = false;
    let loading = false;
    let timer: ReturnType<typeof setTimeout>;
    function schedule() {
      clearTimeout(timer);
      if (loading) pending = true;
      else timer = setTimeout(refresh, 150);
    }
    async function refresh() {
      loading = true;
      let lookup: Lookup | null = null;
      try {
        const settings = await client.rpc(settingsRpc(moonphaseSettings.id).read, {});
        if (active && settings.status === "ready" && moonphaseSettings.schema.parse(settings.values).showRowBadge) {
          lookup = createLookup(await client.rpc(getMoonphaseStateRpc, {}));
        }
      } catch {
        // A disconnected host or incompatible settings must not break a sidebar.
      }
      if (!active) return;
      loading = false;
      provider.lookup = lookup;
      timer = setTimeout(refresh, pending ? 150 : 60_000);
      pending = false;
      for (const notify of listeners) notify();
    }
    const unsubscribe = subscribeMoonphaseBus(hostId, schedule);
    void refresh();
    return () => {
      active = false;
      clearTimeout(timer);
      unsubscribe();
      provider.lookup = null;
    };
  }
  const provider: Provider = {
    lookup: null,
    subscribe(listener) {
      listeners.add(listener);
      if (listeners.size === 1) stop = start();
      return () => {
        if (listeners.delete(listener) && !listeners.size) stop?.();
      };
    },
  };
  registry.hosts.set(hostId, provider);
  for (const notify of registry.listeners) notify();
  return () => {
    stop?.();
    listeners.clear();
    if (registry.hosts.get(hostId) !== provider) return;
    registry.hosts.delete(hostId);
    for (const notify of registry.listeners) notify();
    if (!registry.hosts.size && !registry.listeners.size) delete scope[key];
  };
}
