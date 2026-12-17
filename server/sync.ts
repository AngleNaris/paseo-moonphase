/// <reference types="node" />
import { basename } from "node:path";
import type { PaseoApi } from "./paseo-types";
import type { DiscoveredPaseoProject } from "./store";
import { normalizePathKey } from "../shared/moonphase";

export async function discoverPaseoProjects(paseo: PaseoApi): Promise<DiscoveredPaseoProject[]> {
  const byKey = new Map<string, DiscoveredPaseoProject>();

  const register = (item: DiscoveredPaseoProject) => {
    const cleanName = item.name.trim();
    if (!cleanName) return;
    const pathKey = normalizePathKey(item.rootPath);
    const dedupeKey = item.paseoProjectId || pathKey || cleanName.toLowerCase();
    const existing = byKey.get(dedupeKey);
    if (!existing) {
      byKey.set(dedupeKey, {
        paseoProjectId: item.paseoProjectId,
        name: cleanName,
        ...(item.rootPath ? { rootPath: item.rootPath } : {}),
      });
    } else if (!existing.rootPath && item.rootPath) {
      byKey.set(dedupeKey, { ...existing, rootPath: item.rootPath });
    }
  };

  try {
    const projectRes = await paseo.projects?.list?.();
    const list = Array.isArray(projectRes?.projects) ? projectRes.projects : [];
    for (const p of list) {
      if (!p || typeof p.projectId !== "string") continue;
      const displayName =
        p.projectCustomName?.trim() ||
        p.projectDisplayName?.trim() ||
        (p.projectRootPath ? basename(p.projectRootPath.replace(/[\\/]+$/, "")) : "");
      register({
        paseoProjectId: p.projectId,
        name: displayName || p.projectId,
        ...(p.projectRootPath ? { rootPath: p.projectRootPath } : {}),
      });
    }
  } catch {
    // Fall back to workspace discovery when project directory is unavailable.
  }

  try {
    const wsRes = await paseo.workspaces?.list?.({ page: { limit: 100 } });
    const entries = Array.isArray(wsRes?.entries) ? wsRes.entries : [];
    for (const ws of entries) {
      if (!ws || typeof ws.projectId !== "string") continue;
      const displayName =
        ws.projectCustomName?.trim() ||
        ws.projectDisplayName?.trim() ||
        (ws.projectRootPath ? basename(ws.projectRootPath.replace(/[\\/]+$/, "")) : "") ||
        ws.name?.trim() ||
        "";
      register({
        paseoProjectId: ws.projectId,
        name: displayName || ws.projectId,
        ...(ws.projectRootPath ? { rootPath: ws.projectRootPath } : {}),
      });
    }
  } catch {
    // Ignore workspace listing error when daemon is busy.
  }

  return Array.from(byKey.values());
}
