import { existsSync } from "node:fs";
import { join } from "node:path";
import { normalizePathKey } from "../shared/project-routing.mjs";

// Run read-only queries as the distribution user for WSL checkouts. Windows
// Git may reject their ownership. Do not relax safe.directory on the host.
export function gitCommand(cwd, args, platform = process.platform) {
  const wsl = platform === "win32" &&
    /^\/\/(?:wsl\.localhost|wsl\$)\/([\w.-]+)(\/.+)$/i.exec(cwd.replace(/\\/g, "/"));
  if (wsl) {
    return {
      file: "wsl.exe",
      args: ["--distribution", wsl[1], "--cd", wsl[2], "--exec", "git", "--no-optional-locks", ...args],
    };
  }
  return { file: "git", args, cwd };
}

// A nested package can use its tracked parent's Git checkout. Never climb
// into an arbitrary enclosing repository or copy its release tags.
export function gitScope(rootPath, projects) {
  const root = normalizePathKey(rootPath);
  if (!root) return null;
  const ownsRepo = existsSync(join(rootPath, ".git"));
  const excludes = [];
  let hasParent = false;
  for (const p of projects) {
    if (!p.tracked || p.archived || !p.rootPath) continue;
    const path = normalizePathKey(p.rootPath);
    if (!ownsRepo && path && root.startsWith(path + "/") && existsSync(join(p.rootPath, ".git"))) {
      hasParent = true;
    }
    if (path.startsWith(root + "/")) {
      // Preserve Git's case and treat brackets and other glob characters literally.
      const relative = p.rootPath.trim().replace(/[\\/]+/g, "/").replace(/\/+$/, "")
        .split("/").slice(root.split("/").length).join("/");
      excludes.push(":(exclude,literal)" + relative);
    }
  }
  if (!ownsRepo && !hasParent) return null;
  return { ownsRepo, pathspec: hasParent || excludes.length ? ["--", ".", ...excludes] : [] };
}
