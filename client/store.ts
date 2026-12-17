import { useRpc, useSettings } from "@getpaseo/plugin/client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import {
  DEFAULT_MOON_SETTINGS,
  deleteMilestoneRpc,
  deleteProgressEntryRpc,
  deleteProjectRpc,
  exportBackupRpc,
  getMoonphaseStateRpc,
  importBackupRpc,
  logProgressRpc,
  moonphaseSettings,
  reviewProposalRpc,
  syncPaseoProjectsRpc,
  syncProjectSignalsRpc,
  updateProgressEntryRpc,
  upsertMilestoneRpc,
  upsertProjectRpc,
  type MoonSettings,
  type MoonStateSnapshot,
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

export function useMoonphaseState(hostId: string, autoSync?: boolean) {
  const queryClient = useQueryClient();
  const getState = useRpc(getMoonphaseStateRpc);
  const queryKey = moonphaseStateQueryKey(hostId);

  const query = useQuery({
    queryKey,
    queryFn: () => getState(autoSync !== undefined ? { autoSync } : {}),
    staleTime: 10_000,
  });

  useEffect(() => {
    return subscribeMoonphaseBus(hostId, (ev) => {
      if (ev.type === "updated") {
        void queryClient.invalidateQueries({ queryKey });
      }
    });
  }, [hostId, queryClient, queryKey]);

  return query;
}

export function useMoonphaseMutations(hostId: string) {
  const queryClient = useQueryClient();
  const queryKey = moonphaseStateQueryKey(hostId);
  const applyState = (state: MoonStateSnapshot) => {
    queryClient.setQueryData(queryKey, state);
  };

  const syncProjectsRpcFn = useRpc(syncPaseoProjectsRpc);
  const syncSignalsRpcFn = useRpc(syncProjectSignalsRpc);
  const upsertProjectRpcFn = useRpc(upsertProjectRpc);
  const deleteProjectRpcFn = useRpc(deleteProjectRpc);
  const logProgressRpcFn = useRpc(logProgressRpc);
  const updateEntryRpcFn = useRpc(updateProgressEntryRpc);
  const deleteEntryRpcFn = useRpc(deleteProgressEntryRpc);
  const reviewProposalRpcFn = useRpc(reviewProposalRpc);
  const upsertMilestoneRpcFn = useRpc(upsertMilestoneRpc);
  const deleteMilestoneRpcFn = useRpc(deleteMilestoneRpc);
  const exportBackupRpcFn = useRpc(exportBackupRpc);
  const importBackupRpcFn = useRpc(importBackupRpc);

  const syncProjects = useMutation({
    mutationFn: (input: Parameters<typeof syncProjectsRpcFn>[0]) => syncProjectsRpcFn(input),
    onSuccess: (res) => applyState(res.state),
  });
  const syncSignals = useMutation({
    mutationFn: (input: Parameters<typeof syncSignalsRpcFn>[0]) => syncSignalsRpcFn(input),
    onSuccess: (res) => applyState(res.state),
  });
  const upsertProject = useMutation({
    mutationFn: (input: Parameters<typeof upsertProjectRpcFn>[0]) => upsertProjectRpcFn(input),
    onSuccess: (res) => applyState(res.state),
  });
  const deleteProject = useMutation({
    mutationFn: (input: Parameters<typeof deleteProjectRpcFn>[0]) => deleteProjectRpcFn(input),
    onSuccess: (res) => applyState(res.state),
  });
  const logProgress = useMutation({
    mutationFn: (input: Parameters<typeof logProgressRpcFn>[0]) => logProgressRpcFn(input),
    onSuccess: (res) => applyState(res.state),
  });
  const updateEntry = useMutation({
    mutationFn: (input: Parameters<typeof updateEntryRpcFn>[0]) => updateEntryRpcFn(input),
    onSuccess: (res) => applyState(res.state),
  });
  const deleteEntry = useMutation({
    mutationFn: (input: Parameters<typeof deleteEntryRpcFn>[0]) => deleteEntryRpcFn(input),
    onSuccess: (res) => applyState(res.state),
  });
  const reviewProposal = useMutation({
    mutationFn: (input: Parameters<typeof reviewProposalRpcFn>[0]) => reviewProposalRpcFn(input),
    onSuccess: (res) => applyState(res.state),
  });
  const upsertMilestone = useMutation({
    mutationFn: (input: Parameters<typeof upsertMilestoneRpcFn>[0]) => upsertMilestoneRpcFn(input),
    onSuccess: (res) => applyState(res.state),
  });
  const deleteMilestone = useMutation({
    mutationFn: (input: Parameters<typeof deleteMilestoneRpcFn>[0]) => deleteMilestoneRpcFn(input),
    onSuccess: (res) => applyState(res.state),
  });
  const exportBackup = useMutation({
    mutationFn: (input: Parameters<typeof exportBackupRpcFn>[0]) => exportBackupRpcFn(input),
  });
  const importBackup = useMutation({
    mutationFn: (input: Parameters<typeof importBackupRpcFn>[0]) => importBackupRpcFn(input),
    onSuccess: (res) => applyState(res.state),
  });

  return {
    syncProjects,
    syncSignals,
    upsertProject,
    deleteProject,
    logProgress,
    updateEntry,
    deleteEntry,
    reviewProposal,
    upsertMilestone,
    deleteMilestone,
    exportBackup,
    importBackup,
  };
}
