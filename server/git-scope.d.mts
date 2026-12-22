import type { MoonProject } from "../shared/contracts";
export function gitCommand(cwd: string, args: readonly string[], platform?: string): {
  file: string;
  args: readonly string[];
  cwd?: string;
};
export function gitScope(rootPath: string, projects: readonly MoonProject[]): {
  ownsRepo: boolean;
  pathspec: string[];
} | null;
