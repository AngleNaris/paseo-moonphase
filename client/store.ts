import { useRpc, useSettings } from "@getpaseo/plugin/client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo } from "react";
import {
  DEFAULT_MOON_SETTINGS,
  getMoonphaseStateRpc,
  moonphaseSettings,
  type MoonSettings,
  type MoonStreamEvent,
} from "../shared/contracts";

type HostListener = (event: MoonStreamEvent) => void;
const listenersByHost = new Map<string, Set<HostListener>>();

export function moonphaseStateQueryKey(hostId: string) {
  return ["paseo-moonphase", "state", hostId] as const;
}

export function publishMoonphaseEvent(hostId: string, event: MoonStreamEvent): void {
  const set = listenersByHost.get(hostId);
  if (!set) return;
  for (const fn of set) {
    fn(event);
  }
}

export function subscribeMoonphaseBus(hostId: string, listener: HostListener): () => void {
  let set = listenersByHost.get(hostId);
  if (!set) {
    set = new Set();
    listenersByHost.set(hostId, set);
  }
  set.add(listener);
  return () => {
    set?.delete(listener);
    if (set && set.size === 0) {
      listenersByHost.delete(hostId);
    }
  };
}

export function useMoonphaseSettingsValues(): MoonSettings {
  const settings = useSettings(moonphaseSettings);
  return settings.status === "ready" ? settings.values : DEFAULT_MOON_SETTINGS;
}

type HostWatch = { count: number; stop: () => void };
const watchers = new WeakMap<ReturnType<typeof useQueryClient>, Map<string, HostWatch>>();

function watchHost(hostId: string, client: ReturnType<typeof useQueryClient>) {
  const hosts = watchers.get(client) ?? new Map<string, HostWatch>();
  watchers.set(client, hosts);
  let watcher = hosts.get(hostId);
  if (!watcher) {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const unsubscribe = subscribeMoonphaseBus(hostId, () => {
      if (timer) return;
      timer = setTimeout(() => {
        timer = undefined;
        void client.invalidateQueries({ queryKey: moonphaseStateQueryKey(hostId) });
      }, 150);
    });
    watcher = { count: 0, stop() { clearTimeout(timer); unsubscribe(); } };
    hosts.set(hostId, watcher);
  }
  watcher.count++;
  return () => {
    if (--watcher.count === 0) {
      watcher.stop();
      hosts.delete(hostId);
    }
  };
}

export function useMoonphaseState(hostId: string, watch = true) {
  const queryClient = useQueryClient();
  const getState = useRpc(getMoonphaseStateRpc);
  const queryKey = useMemo(() => moonphaseStateQueryKey(hostId), [hostId]);

  const query = useQuery({
    queryKey,
    queryFn: () => getState({}),
    refetchInterval: watch ? 60_000 : false,
    staleTime: 10_000,
  });

  useEffect(() => {
    // Many workspace badges can observe the same cache. Coalesce scan bursts.
    return watchHost(hostId, queryClient);
  }, [hostId, queryClient]);

  return query;
}
