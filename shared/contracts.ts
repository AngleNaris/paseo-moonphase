import { defineRpc, defineSettings, defineSubscription } from "@getpaseo/plugin";
import { z } from "zod";
import {
  MOON_ENTRY_KINDS,
  MOON_ENTRY_SOURCES,
  MOON_HORIZONS,
  MOON_MILESTONE_STATUSES,
  MOON_PHASES,
  MOON_PROGRESS_MODES,
} from "./moonphase";

export {
  MOON_ENTRY_KINDS,
  MOON_ENTRY_SOURCES,
  MOON_HORIZONS,
  MOON_MILESTONE_STATUSES,
  MOON_PHASES,
  MOON_PROGRESS_MODES,
  type MoonEntryKind,
  type MoonEntrySource,
  type MoonHorizon,
  type MoonMilestoneStatus,
  type MoonPhase,
  type MoonProgressMode,
} from "./moonphase";

export const MOONPHASE_PLUGIN_ID = "paseo-moonphase";
export const MOONPHASE_SCHEMA_VERSION = 1;

export const MoonPhaseSchema = z.enum(MOON_PHASES);
export const MoonProgressModeSchema = z.enum(MOON_PROGRESS_MODES);
export const MoonMilestoneStatusSchema = z.enum(MOON_MILESTONE_STATUSES);
export const MoonEntryKindSchema = z.enum(MOON_ENTRY_KINDS);
export const MoonEntrySourceSchema = z.enum(MOON_ENTRY_SOURCES);
export const MoonHorizonSchema = z.enum(MOON_HORIZONS);

export const DateKeySchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const MoonProjectSchema = z.object({
  id: z.string().min(1).max(120),
  name: z.string().min(1).max(160),
  paseoProjectId: z.string().max(160).optional(),
  rootPath: z.string().max(500).optional(),
  phase: MoonPhaseSchema.default("new_moon"),
  progress: z.number().int().min(0).max(100).default(0),
  progressMode: MoonProgressModeSchema.default("manual"),
  summary: z.string().max(400).default(""),
  targetDate: DateKeySchema.optional(),
  archived: z.boolean().default(false),
  createdAt: z.string(),
  updatedAt: z.string(),
  lastProgressAt: z.string().nullable().default(null),
});
export type MoonProject = z.infer<typeof MoonProjectSchema>;

export const MoonMilestoneSchema = z.object({
  id: z.string().min(1).max(120),
  projectId: z.string().min(1).max(120),
  title: z.string().min(1).max(200),
  status: MoonMilestoneStatusSchema.default("planned"),
  targetDate: DateKeySchema.optional(),
  completedAt: z.string().optional(),
  order: z.number().int().min(0).default(0),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type MoonMilestone = z.infer<typeof MoonMilestoneSchema>;

export const MoonProgressEntrySchema = z.object({
  id: z.string().min(1).max(120),
  projectId: z.string().min(1).max(120),
  kind: MoonEntryKindSchema.default("checkpoint"),
  title: z.string().min(1).max(240),
  detail: z.string().max(2000).optional(),
  progressAfter: z.number().int().min(0).max(100).optional(),
  progressDelta: z.number().int().min(-100).max(100).optional(),
  phaseBefore: MoonPhaseSchema.optional(),
  phaseAfter: MoonPhaseSchema.optional(),
  milestoneId: z.string().max(120).optional(),
  source: MoonEntrySourceSchema.default("manual"),
  workspaceId: z.string().max(160).optional(),
  occurredAt: z.string(),
  createdAt: z.string(),
});
export type MoonProgressEntry = z.infer<typeof MoonProgressEntrySchema>;

export const MoonSnapshotSchema = z.object({
  date: DateKeySchema,
  projectId: z.string().min(1).max(120),
  progress: z.number().int().min(0).max(100),
  phase: MoonPhaseSchema,
  note: z.string().max(200).optional(),
});
export type MoonSnapshot = z.infer<typeof MoonSnapshotSchema>;

export const MoonDailyPulseSchema = z.object({
  date: DateKeySchema,
  projectId: z.string().min(1).max(120),
  turns: z.number().int().min(0).default(0),
  workspacesCreated: z.number().int().min(0).default(0),
});
export type MoonDailyPulse = z.infer<typeof MoonDailyPulseSchema>;

export const MoonPersistedDataSchema = z.object({
  schemaVersion: z.number().int().min(1).default(MOONPHASE_SCHEMA_VERSION),
  seq: z.number().int().min(0).default(0),
  lastSyncedAt: z.string().nullable().default(null),
  projects: z.array(MoonProjectSchema).default([]),
  milestones: z.array(MoonMilestoneSchema).default([]),
  entries: z.array(MoonProgressEntrySchema).default([]),
  snapshots: z.array(MoonSnapshotSchema).default([]),
  pulses: z.array(MoonDailyPulseSchema).default([]),
});
export type MoonPersistedData = z.infer<typeof MoonPersistedDataSchema>;

export const MoonStateSnapshotSchema = MoonPersistedDataSchema.extend({
  storagePath: z.string(),
  storageError: z.string().nullable(),
});
export type MoonStateSnapshot = z.infer<typeof MoonStateSnapshotSchema>;

export const MoonSettingsSchema = z.object({
  defaultHorizon: MoonHorizonSchema.default("90d"),
  stagnantDays: z.number().int().min(1).max(365).default(14),
  autoSyncProjects: z.boolean().default(true),
  autoTrackActivity: z.boolean().default(true),
  showRowBadge: z.boolean().default(true),
  enableAgentTools: z.boolean().default(true),
});
export type MoonSettings = z.infer<typeof MoonSettingsSchema>;

export const DEFAULT_MOON_SETTINGS: MoonSettings = MoonSettingsSchema.parse({});

export const moonphaseSettings = defineSettings({
  id: "moonphase-settings",
  scope: "host",
  version: 1,
  schema: MoonSettingsSchema,
});

export const MoonStreamEventSchema = z.object({
  type: z.enum(["connected", "updated"]),
  seq: z.number().int().min(0),
  reason: z.string().optional(),
});
export type MoonStreamEvent = z.infer<typeof MoonStreamEventSchema>;

export const getMoonphaseStateRpc = defineRpc({
  name: "moonphase.state.get",
  input: z.object({
    autoSync: z.boolean().optional(),
  }),
  output: MoonStateSnapshotSchema,
});

export const syncPaseoProjectsRpc = defineRpc({
  name: "moonphase.projects.sync",
  input: z.object({}),
  output: z.object({
    addedCount: z.number().int().min(0),
    linkedCount: z.number().int().min(0),
    totalDiscovered: z.number().int().min(0),
    state: MoonStateSnapshotSchema,
  }),
});

export const upsertProjectRpc = defineRpc({
  name: "moonphase.project.upsert",
  input: z.object({
    id: z.string().min(1).max(120).optional(),
    name: z.string().min(1).max(160),
    paseoProjectId: z.string().max(160).nullable().optional(),
    rootPath: z.string().max(500).nullable().optional(),
    phase: MoonPhaseSchema.optional(),
    progress: z.number().int().min(0).max(100).optional(),
    progressMode: MoonProgressModeSchema.optional(),
    summary: z.string().max(400).optional(),
    targetDate: DateKeySchema.nullable().optional(),
    archived: z.boolean().optional(),
  }),
  output: z.object({
    project: MoonProjectSchema,
    state: MoonStateSnapshotSchema,
  }),
});

export const deleteProjectRpc = defineRpc({
  name: "moonphase.project.delete",
  input: z.object({
    projectId: z.string().min(1).max(120),
  }),
  output: z.object({
    deleted: z.boolean(),
    state: MoonStateSnapshotSchema,
  }),
});

export const logProgressRpc = defineRpc({
  name: "moonphase.progress.log",
  input: z.object({
    projectId: z.string().min(1).max(120).optional(),
    paseoProjectId: z.string().max(160).optional(),
    projectName: z.string().max(160).optional(),
    rootPath: z.string().max(500).optional(),
    kind: MoonEntryKindSchema.optional(),
    title: z.string().min(1).max(240),
    detail: z.string().max(2000).optional(),
    progressAfter: z.number().int().min(0).max(100).optional(),
    phaseAfter: MoonPhaseSchema.optional(),
    source: MoonEntrySourceSchema.optional(),
    workspaceId: z.string().max(160).optional(),
    occurredAt: z.string().optional(),
  }),
  output: z.object({
    entry: MoonProgressEntrySchema,
    project: MoonProjectSchema,
    state: MoonStateSnapshotSchema,
  }),
});

export const deleteProgressEntryRpc = defineRpc({
  name: "moonphase.progress.delete",
  input: z.object({
    entryId: z.string().min(1).max(120),
  }),
  output: z.object({
    deleted: z.boolean(),
    state: MoonStateSnapshotSchema,
  }),
});

export const upsertMilestoneRpc = defineRpc({
  name: "moonphase.milestone.upsert",
  input: z.object({
    id: z.string().min(1).max(120).optional(),
    projectId: z.string().min(1).max(120),
    title: z.string().min(1).max(200),
    status: MoonMilestoneStatusSchema.optional(),
    targetDate: DateKeySchema.nullable().optional(),
    logOnComplete: z.boolean().optional(),
  }),
  output: z.object({
    milestone: MoonMilestoneSchema,
    project: MoonProjectSchema,
    state: MoonStateSnapshotSchema,
  }),
});

export const deleteMilestoneRpc = defineRpc({
  name: "moonphase.milestone.delete",
  input: z.object({
    milestoneId: z.string().min(1).max(120),
  }),
  output: z.object({
    deleted: z.boolean(),
    state: MoonStateSnapshotSchema,
  }),
});

export const exportBackupRpc = defineRpc({
  name: "moonphase.backup.export",
  input: z.object({
    horizon: MoonHorizonSchema.default("90d"),
  }),
  output: z.object({
    exportedAt: z.string(),
    json: z.string(),
    markdown: z.string(),
  }),
});

export const importBackupRpc = defineRpc({
  name: "moonphase.backup.import",
  input: z.object({
    json: z.string().min(2).max(10 * 1024 * 1024),
    mode: z.enum(["merge", "replace"]).default("merge"),
  }),
  output: z.object({
    importedProjects: z.number().int().min(0),
    importedEntries: z.number().int().min(0),
    importedMilestones: z.number().int().min(0),
    state: MoonStateSnapshotSchema,
  }),
});

export const moonphaseEventsSubscription = defineSubscription({
  name: "moonphase.events",
  input: z.object({
    sinceSeq: z.number().int().min(0).optional(),
  }),
  event: MoonStreamEventSchema,
});
