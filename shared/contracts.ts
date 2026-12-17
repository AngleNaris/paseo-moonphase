import { defineRpc, defineSettings, defineSubscription } from "@getpaseo/plugin";
import { z } from "zod";
import {
  MOON_ENTRY_KINDS,
  MOON_ENTRY_SOURCES,
  MOON_HORIZONS,
  MOON_MILESTONE_STATUSES,
  MOON_PHASES,
  MOON_PROGRESS_MODES,
  MOON_PROPOSAL_STATUSES,
  MOON_TURN_CAPTURE_MODES,
} from "./moonphase";

export {
  MOON_ENTRY_KINDS,
  MOON_ENTRY_SOURCES,
  MOON_HORIZONS,
  MOON_MILESTONE_STATUSES,
  MOON_PHASES,
  MOON_PROGRESS_MODES,
  MOON_PROPOSAL_STATUSES,
  MOON_TURN_CAPTURE_MODES,
  type MoonEntryKind,
  type MoonEntrySource,
  type MoonHorizon,
  type MoonMilestoneStatus,
  type MoonPhase,
  type MoonProgressMode,
  type MoonProposalStatus,
  type MoonTurnCaptureMode,
} from "./moonphase";

export const MOONPHASE_PLUGIN_ID = "paseo-moonphase";
export const MOONPHASE_SCHEMA_VERSION = 2;

export const MoonPhaseSchema = z.enum(MOON_PHASES);
export const MoonProgressModeSchema = z.enum(MOON_PROGRESS_MODES);
export const MoonMilestoneStatusSchema = z.enum(MOON_MILESTONE_STATUSES);
export const MoonEntryKindSchema = z.enum(MOON_ENTRY_KINDS);
export const MoonEntrySourceSchema = z.enum(MOON_ENTRY_SOURCES);
export const MoonHorizonSchema = z.enum(MOON_HORIZONS);
export const MoonProposalStatusSchema = z.enum(MOON_PROPOSAL_STATUSES);
export const MoonTurnCaptureModeSchema = z.enum(MOON_TURN_CAPTURE_MODES);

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
  tracked: z.boolean().default(false),
  createdAt: z.string(),
  updatedAt: z.string(),
  lastProgressAt: z.string().nullable().default(null),
  lastGitSyncAt: z.string().nullable().optional(),
  lastStarcodeSyncAt: z.string().nullable().optional(),
});
export type MoonProject = z.infer<typeof MoonProjectSchema>;

export const MoonMilestoneSchema = z.object({
  id: z.string().min(1).max(120),
  projectId: z.string().min(1).max(120),
  title: z.string().min(1).max(200),
  status: MoonMilestoneStatusSchema.default("planned"),
  targetDate: DateKeySchema.optional(),
  completedAt: z.string().optional(),
  externalRef: z.string().max(200).optional(),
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
  dedupeKey: z.string().max(240).optional(),
  evidence: z.string().max(400).optional(),
  agentId: z.string().max(160).optional(),
  workspaceId: z.string().max(160).optional(),
  occurredAt: z.string(),
  createdAt: z.string(),
  updatedAt: z.string().optional(),
});
export type MoonProgressEntry = z.infer<typeof MoonProgressEntrySchema>;

export const MoonProposalSchema = z.object({
  id: z.string().min(1).max(120),
  projectId: z.string().min(1).max(120),
  kind: MoonEntryKindSchema.default("checkpoint"),
  title: z.string().min(1).max(240),
  detail: z.string().max(2000).optional(),
  suggestedProgress: z.number().int().min(0).max(100).optional(),
  suggestedPhase: MoonPhaseSchema.optional(),
  source: MoonEntrySourceSchema.default("turn"),
  dedupeKey: z.string().max(240).optional(),
  evidence: z.string().max(400).optional(),
  agentId: z.string().max(160).optional(),
  agentTitle: z.string().max(160).optional(),
  workspaceId: z.string().max(160).optional(),
  status: MoonProposalStatusSchema.default("pending"),
  occurredAt: z.string(),
  createdAt: z.string(),
  resolvedAt: z.string().optional(),
});
export type MoonProposal = z.infer<typeof MoonProposalSchema>;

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
  commits: z.number().int().min(0).default(0),
});
export type MoonDailyPulse = z.infer<typeof MoonDailyPulseSchema>;

export const MoonPersistedDataSchema = z.object({
  schemaVersion: z.number().int().min(1).default(MOONPHASE_SCHEMA_VERSION),
  seq: z.number().int().min(0).default(0),
  lastSyncedAt: z.string().nullable().default(null),
  lastSignalSyncAt: z.string().nullable().default(null),
  lastRemindedAtByProject: z.record(z.string(), z.string()).default({}),
  dismissedDedupeKeys: z.array(z.string().max(240)).default([]),
  projects: z.array(MoonProjectSchema).default([]),
  milestones: z.array(MoonMilestoneSchema).default([]),
  entries: z.array(MoonProgressEntrySchema).default([]),
  proposals: z.array(MoonProposalSchema).default([]),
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
  autoSyncGit: z.boolean().default(true),
  autoSyncStarcode: z.boolean().default(true),
  turnCaptureMode: MoonTurnCaptureModeSchema.default("auto"),
  signalSyncIntervalMinutes: z.number().int().min(0).max(1440).default(30),
  enableStagnantReminders: z.boolean().default(false),
  showRowBadge: z.boolean().default(true),
  enableAgentTools: z.boolean().default(true),
});
export type MoonSettings = z.infer<typeof MoonSettingsSchema>;

export const DEFAULT_MOON_SETTINGS: MoonSettings = MoonSettingsSchema.parse({});

export const moonphaseSettings = defineSettings({
  id: "moonphase-settings",
  scope: "host",
  version: 2,
  schema: MoonSettingsSchema,
  migrate(values) {
    if (!values || typeof values !== "object") return DEFAULT_MOON_SETTINGS;
    return MoonSettingsSchema.parse(values);
  },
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
  input: z.object({
    includeSignals: z.boolean().optional(),
  }),
  output: z.object({
    addedCount: z.number().int().min(0),
    linkedCount: z.number().int().min(0),
    totalDiscovered: z.number().int().min(0),
    gitEntriesAdded: z.number().int().min(0).default(0),
    gitCommitsIndexed: z.number().int().min(0).default(0),
    starcodeMilestonesSynced: z.number().int().min(0).default(0),
    state: MoonStateSnapshotSchema,
  }),
});

export const syncProjectSignalsRpc = defineRpc({
  name: "moonphase.signals.sync",
  input: z.object({
    projectId: z.string().min(1).max(120).optional(),
    includeGit: z.boolean().optional(),
    includeStarcode: z.boolean().optional(),
    gitDays: z.number().int().min(7).max(365).optional(),
  }),
  output: z.object({
    projectsScanned: z.number().int().min(0),
    gitCommitsIndexed: z.number().int().min(0),
    gitEntriesAdded: z.number().int().min(0),
    starcodeMilestonesSynced: z.number().int().min(0),
    starcodeEntriesAdded: z.number().int().min(0),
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
    tracked: z.boolean().optional(),
  }),
  output: z.object({
    project: MoonProjectSchema,
    state: MoonStateSnapshotSchema,
  }),
});

export const setTrackingRpc = defineRpc({
  name: "moonphase.projects.track",
  input: z.object({
    changes: z.array(z.object({
      projectId: z.string().min(1).max(120),
      tracked: z.boolean(),
    })).min(1).max(500),
  }),
  output: MoonStateSnapshotSchema,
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
    dedupeKey: z.string().max(240).optional(),
    evidence: z.string().max(400).optional(),
    agentId: z.string().max(160).optional(),
    workspaceId: z.string().max(160).optional(),
    occurredAt: z.string().optional(),
  }),
  output: z.object({
    entry: MoonProgressEntrySchema,
    project: MoonProjectSchema,
    deduplicated: z.boolean().optional(),
    state: MoonStateSnapshotSchema,
  }),
});

export const updateProgressEntryRpc = defineRpc({
  name: "moonphase.progress.update",
  input: z.object({
    entryId: z.string().min(1).max(120),
    title: z.string().min(1).max(240).optional(),
    detail: z.string().max(2000).nullable().optional(),
    kind: MoonEntryKindSchema.optional(),
    progressAfter: z.number().int().min(0).max(100).nullable().optional(),
    phaseAfter: MoonPhaseSchema.nullable().optional(),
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

export const reviewProposalRpc = defineRpc({
  name: "moonphase.proposal.review",
  input: z.object({
    proposalId: z.string().min(1).max(120),
    action: z.enum(["accept", "dismiss"]),
    title: z.string().min(1).max(240).optional(),
    detail: z.string().max(2000).optional(),
    kind: MoonEntryKindSchema.optional(),
    progressAfter: z.number().int().min(0).max(100).optional(),
    phaseAfter: MoonPhaseSchema.optional(),
  }),
  output: z.object({
    proposal: MoonProposalSchema,
    entry: MoonProgressEntrySchema.optional(),
    project: MoonProjectSchema.optional(),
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
    externalRef: z.string().max(200).optional(),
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
