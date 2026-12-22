// Shared by the Paseo bundles and the dependency-free CLI / stdio MCP.
export function normalizePathKey(path) {
  return (path ?? "").trim().replace(/[\\/]+/g, "/").replace(/\/+$/, "")
    .toLowerCase().replace(/^\/wsl\$\//, "/wsl.localhost/");
}

export function projectAtPath(projects, path) {
  const key = normalizePathKey(path);
  if (!key) return undefined;
  let best;
  let length = 0;
  for (const project of projects) {
    const root = normalizePathKey(project.rootPath);
    if (root && root.length > length && (key === root || key.startsWith(root + "/"))) {
      best = project;
      length = root.length;
    }
  }
  return best;
}

// A workspace can refine a stale ancestor ID, but must never hijack an
// unrelated coordinator target or turn a parent cwd into a child override.
export function preferNested(target, local) {
  const parent = normalizePathKey(target?.rootPath);
  return parent && normalizePathKey(local?.rootPath).startsWith(parent + "/") ? local : target;
}

// Coordinators outside the checkout have no local path evidence. A child
// name in a parent plan is ambiguous, never silently move it based on prose.
export function planTargetError(projects, target, workspacePath, rootPath, text) {
  const local = projectAtPath(projects, workspacePath);
  if (preferNested(target, local) !== target ||
      preferNested(target, projectAtPath(projects, rootPath)) !== target) {
    return "Cannot change a parent project from its nested workspace. Use the local project ID.";
  }
  if (!text || !target.tracked || local?.id === target.id ||
      normalizePathKey(rootPath) === normalizePathKey(target.rootPath)) return;
  const child = projects.find(p => p.tracked && !p.archived && p.name !== target.name &&
    preferNested(target, p) === p && p.id !== target.id &&
    text.toLowerCase().includes(p.name.toLowerCase()));
  if (child) {
    return "Plan mentions nested project " + child.name + " (" + child.id +
      "). Use its ID for child work or pass the exact parent rootPath for a shared plan.";
  }
}

export function resolveProject(projects, match) {
  const byId = (match.projectId && projects.find(p => p.id === match.projectId))
    || (match.paseoProjectId && projects.find(p => p.paseoProjectId === match.paseoProjectId));
  const byPath = projectAtPath(projects, match.rootPath);
  const name = match.name?.trim().toLowerCase();
  const target = byId ? preferNested(byId, byPath)
    : byPath ?? (name ? projects.find(p => p.name.trim().toLowerCase() === name) : undefined);
  const local = projectAtPath(projects, match.workspacePath);
  return target ? preferNested(target, local)
    : match.projectId || match.paseoProjectId || match.rootPath || name ? undefined : local;
}
