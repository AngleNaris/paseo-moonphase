#!/usr/bin/env node
/**
 * Zero-dependency CLI for writing/syncing Moonphase progress from scripts, git hooks, or external agents.
 * Usage:
 *   node bin/moonphase-cli.mjs get [--project <name>] [--all] [--candidates] [--json]
 *   node bin/moonphase-cli.mjs log --project <name> --title <summary> [--progress <0-100>] [--kind <kind>] [--phase <phase>] [--dedupe-key <key>] [--detail <text>] [--date <YYYY-MM-DD>] [--json]
 *   node bin/moonphase-cli.mjs milestone --project <name> --title <title> [--status planned|in_progress|done] [--target <YYYY-MM-DD>] [--json]
 *   node bin/moonphase-cli.mjs project --name <name> [--tracked true|false] [--summary <text>] [--phase <phase>] [--progress <0-100>] [--root <path>] [--json]
 *   node bin/moonphase-cli.mjs sync [--project <name>] [--days <n>] [--json]
 *   node bin/moonphase-cli.mjs proposal --id <proposalId> --action accept|dismiss [--title <text>] [--progress <0-100>] [--json]
 */
import {
  getProgressAction,
  logProgressAction,
  resolveStorePath,
  reviewProposalAction,
  syncSignalsAction,
  upsertMilestoneAction,
  upsertProjectAction,
} from "./store-bridge.mjs";

function parseArgs(argv) {
  const [cmd, ...rest] = argv;
  const flags = {};
  for (let i = 0; i < rest.length; i++) {
    const token = rest[i];
    if (!token.startsWith("--")) continue;
    const key = token.slice(2);
    const next = rest[i + 1];
    if (!next || next.startsWith("--")) {
      flags[key] = true;
    } else {
      flags[key] = next;
      i += 1;
    }
  }
  return { cmd, flags };
}

const { cmd, flags } = parseArgs(process.argv.slice(2));
const storePath = resolveStorePath(typeof flags.store === "string" ? flags.store : process.env.MOONPHASE_STORE_PATH);
const asJson = Boolean(flags.json);

try {
  let result;
  if (!cmd || cmd === "help" || flags.help) {
    console.log(
      "Usage: moonphase-cli <get|log|milestone|project|sync|proposal> [options]\n" +
        "  get       --project <name> | --all | --candidates [--json]\n" +
        "  log       --project <name> --title <summary> [--progress 0-100] [--kind checkpoint|milestone|phase_change|blocker|decision] [--dedupe-key <key>] [--json]\n" +
        "  milestone --project <name> --title <title> [--status planned|in_progress|done] [--json]\n" +
        "  project   --name <name> [--tracked true|false] [--summary <text>] [--phase <phase>] [--progress 0-100] [--root <path>] [--json]\n" +
        "  sync      [--project <name>] [--days 180] [--json]\n" +
        "  proposal  --id <proposalId> --action accept|dismiss [--json]",
    );
    process.exit(0);
  } else if (cmd === "get") {
    result = getProgressAction(storePath, {
      projectId: typeof flags["project-id"] === "string" ? flags["project-id"] : undefined,
      projectName: typeof flags.project === "string" ? flags.project : undefined,
      rootPath: typeof flags.root === "string" ? flags.root : undefined,
      includeAll: Boolean(flags.all),
      includeCandidates: Boolean(flags.candidates),
    });
  } else if (cmd === "log") {
    result = logProgressAction(storePath, {
      workspacePath: process.cwd(),
      projectId: typeof flags["project-id"] === "string" ? flags["project-id"] : undefined,
      projectName: typeof flags.project === "string" ? flags.project : undefined,
      rootPath: typeof flags.root === "string" ? flags.root : undefined,
      title: typeof flags.title === "string" ? flags.title : "",
      detail: typeof flags.detail === "string" ? flags.detail : undefined,
      kind: typeof flags.kind === "string" ? flags.kind : undefined,
      progressAfter: flags.progress !== undefined ? Number(flags.progress) : undefined,
      phaseAfter: typeof flags.phase === "string" ? flags.phase : undefined,
      dedupeKey: typeof flags["dedupe-key"] === "string" ? flags["dedupe-key"] : undefined,
      evidence: typeof flags.evidence === "string" ? flags.evidence : undefined,
      occurredAt: typeof flags.date === "string" ? `${flags.date}T12:00:00.000Z` : undefined,
      source: typeof flags.source === "string" ? flags.source : "agent",
    });
  } else if (cmd === "milestone") {
    result = upsertMilestoneAction(storePath, {
      workspacePath: process.cwd(),
      projectId: typeof flags["project-id"] === "string" ? flags["project-id"] : undefined,
      projectName: typeof flags.project === "string" ? flags.project : undefined,
      rootPath: typeof flags.root === "string" ? flags.root : undefined,
      title: typeof flags.title === "string" ? flags.title : "",
      status: typeof flags.status === "string" ? flags.status : undefined,
      targetDate: typeof flags.target === "string" ? flags.target : undefined,
      source: "agent",
    });
  } else if (cmd === "project") {
    if (flags.tracked !== undefined && !["true", "false"].includes(flags.tracked)) {
      throw new Error("--tracked requires true or false");
    }
    result = upsertProjectAction(storePath, {
      workspacePath: process.cwd(),
      tracked: flags.tracked === undefined ? undefined : flags.tracked === "true",
      projectId: typeof flags["project-id"] === "string" ? flags["project-id"] : undefined,
      name: typeof flags.name === "string" ? flags.name : "",
      summary: typeof flags.summary === "string" ? flags.summary : undefined,
      phase: typeof flags.phase === "string" ? flags.phase : undefined,
      progress: flags.progress !== undefined ? Number(flags.progress) : undefined,
      progressMode: typeof flags.mode === "string" ? flags.mode : undefined,
      rootPath: typeof flags.root === "string" ? flags.root : undefined,
    });
  } else if (cmd === "sync") {
    result = await syncSignalsAction(storePath, {
      projectId: typeof flags["project-id"] === "string" ? flags["project-id"] : undefined,
      projectName: typeof flags.project === "string" ? flags.project : undefined,
      gitDays: flags.days !== undefined ? Number(flags.days) : undefined,
    });
  } else if (cmd === "proposal") {
    result = reviewProposalAction(storePath, {
      proposalId: typeof flags.id === "string" ? flags.id : "",
      action: flags.action === "dismiss" ? "dismiss" : "accept",
      title: typeof flags.title === "string" ? flags.title : undefined,
      progressAfter: flags.progress !== undefined ? Number(flags.progress) : undefined,
    });
  } else {
    throw new Error(`Unknown command: ${cmd}`);
  }

  console.log(asJson ? JSON.stringify(result, null, 2) : result.text);
} catch (err) {
  const msg = err instanceof Error ? err.message : String(err);
  if (asJson) console.error(JSON.stringify({ ok: false, error: msg }));
  else console.error(`Error: ${msg}`);
  process.exit(1);
}
