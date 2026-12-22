type Project = { id: string; rootPath?: string; paseoProjectId?: string; name: string; tracked: boolean; archived: boolean };
export function planTargetError(projects: readonly Project[], target: Project, workspacePath?: string, rootPath?: string, text?: string): string | undefined;
type Match = Partial<Record<"projectId" | "paseoProjectId" | "rootPath" | "name" | "workspacePath", string | null>>;
export function normalizePathKey(path?: string | null): string;
export function projectAtPath<T extends Project>(projects: readonly T[], path?: string | null): T | undefined;
export function preferNested<T extends Project>(target: T, local?: T): T;
export function resolveProject<T extends Project>(projects: readonly T[], match: Match): T | undefined;
