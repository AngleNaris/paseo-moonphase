#!/usr/bin/env node
/**
 * Standalone zero-dependency stdio MCP server for Moonphase (`paseo-moonphase`).
 * Works with any MCP client (Antigravity, Claude Code, Codex, Cursor, Paseo MCP fallback).
 * Supports both NDJSON (standard MCP stdio) and Content-Length framed JSON-RPC 2.0.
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

const SERVER_INFO = { name: "paseo-moonphase", version: "0.3.1" };
const storePath = resolveStorePath(process.env.MOONPHASE_STORE_PATH);

const TOOLS = [
  {
    name: "moonphase_get_progress",
    description:
      "Read long-term project phases, progress percentages, milestones, recent timeline entries, and pending proposals from Moonphase.",
    inputSchema: {
      type: "object",
      properties: {
        projectId: { type: "string" },
        projectName: { type: "string" },
        rootPath: { type: "string" },
        includeAll: { type: "boolean" },
        includeCandidates: { type: "boolean", description: "List available projects and tracking choices." },
      },
    },
  },
  {
    name: "moonphase_log_progress",
    description:
      "Record an idempotent progress checkpoint, milestone, phase change, blocker, or decision into Moonphase.",
    inputSchema: {
      type: "object",
      required: ["title"],
      properties: {
        title: { type: "string" },
        detail: { type: "string" },
        kind: { type: "string", enum: ["checkpoint", "milestone", "phase_change", "blocker", "decision"] },
        progressAfter: { type: "integer", minimum: 0, maximum: 100 },
        phaseAfter: {
          type: "string",
          enum: ["new_moon", "waxing_crescent", "first_quarter", "waxing_gibbous", "full_moon", "waning"],
        },
        projectId: { type: "string" },
        paseoProjectId: { type: "string" },
        projectName: { type: "string" },
        rootPath: { type: "string" },
        dedupeKey: { type: "string" },
        evidence: { type: "string" },
        occurredAt: { type: "string" },
      },
    },
  },
  {
    name: "moonphase_upsert_milestone",
    description: "Create, update, or complete a milestone for a tracked Moonphase project.",
    inputSchema: {
      type: "object",
      required: ["title"],
      properties: {
        projectId: { type: "string" },
        projectName: { type: "string" },
        rootPath: { type: "string" },
        milestoneId: { type: "string" },
        externalRef: { type: "string" },
        title: { type: "string" },
        status: { type: "string", enum: ["planned", "in_progress", "done"] },
        targetDate: { type: "string" },
      },
    },
  },
  {
    name: "moonphase_upsert_project",
    description: "Create or update a project. Set tracked explicitly to start or stop automatic tracking. New projects default to untracked.",
    inputSchema: {
      type: "object",
      required: ["name"],
      properties: {
        projectId: { type: "string" },
        name: { type: "string" },
        summary: { type: "string" },
        phase: {
          type: "string",
          enum: ["new_moon", "waxing_crescent", "first_quarter", "waxing_gibbous", "full_moon", "waning"],
        },
        progress: { type: "integer", minimum: 0, maximum: 100 },
        progressMode: { type: "string", enum: ["manual", "milestones"] },
        targetDate: { type: "string" },
        rootPath: { type: "string" },
        tracked: { type: "boolean", description: "Start or stop tracking without deleting history. Use projectId for existing projects." },
        archived: { type: "boolean" },
      },
    },
  },
  {
    name: "moonphase_sync_signals",
    description: "Sync local Git commit history into Moonphase pulses and entries idempotently.",
    inputSchema: {
      type: "object",
      properties: {
        projectId: { type: "string" },
        projectName: { type: "string" },
        gitDays: { type: "integer", minimum: 7, maximum: 365 },
      },
    },
  },
  {
    name: "moonphase_review_proposal",
    description: "Accept or dismiss a pending auto-captured Moonphase progress proposal.",
    inputSchema: {
      type: "object",
      required: ["proposalId", "action"],
      properties: {
        proposalId: { type: "string" },
        action: { type: "string", enum: ["accept", "dismiss"] },
        title: { type: "string" },
        detail: { type: "string" },
        progressAfter: { type: "integer", minimum: 0, maximum: 100 },
      },
    },
  },
];

let useContentLength = false;

function sendMessage(msg) {
  const json = JSON.stringify(msg);
  if (useContentLength) {
    const bytes = Buffer.byteLength(json, "utf8");
    process.stdout.write(`Content-Length: ${bytes}\r\n\r\n${json}`);
  } else {
    process.stdout.write(`${json}\n`);
  }
}

async function handleRequest(msg) {
  if (!msg || typeof msg !== "object") return;
  const { id, method, params } = msg;
  if (method === "notifications/initialized" || id === undefined) return;

  try {
    if (method === "initialize") {
      sendMessage({
        jsonrpc: "2.0",
        id,
        result: {
          protocolVersion: params?.protocolVersion || "2024-11-05",
          capabilities: { tools: {} },
          serverInfo: SERVER_INFO,
        },
      });
      return;
    }
    if (method === "ping") {
      sendMessage({ jsonrpc: "2.0", id, result: {} });
      return;
    }
    if (method === "tools/list") {
      sendMessage({ jsonrpc: "2.0", id, result: { tools: TOOLS } });
      return;
    }
    if (method === "tools/call") {
      const name = params?.name;
      const args = { ...params?.arguments, workspacePath: process.env.MOONPHASE_WORKSPACE_PATH || process.cwd() };
      let out;
      if (name === "moonphase_get_progress") out = getProgressAction(storePath, args);
      else if (name === "moonphase_log_progress") out = logProgressAction(storePath, { ...args, source: "agent" });
      else if (name === "moonphase_upsert_milestone") out = upsertMilestoneAction(storePath, { ...args, source: "agent" });
      else if (name === "moonphase_upsert_project") out = upsertProjectAction(storePath, args);
      else if (name === "moonphase_sync_signals") out = await syncSignalsAction(storePath, args);
      else if (name === "moonphase_review_proposal") out = reviewProposalAction(storePath, args);
      else {
        sendMessage({
          jsonrpc: "2.0",
          id,
          result: { isError: true, content: [{ type: "text", text: `Unknown tool: ${name}` }] },
        });
        return;
      }
      sendMessage({
        jsonrpc: "2.0",
        id,
        result: {
          content: [{ type: "text", text: out.text }],
          structuredContent: out,
        },
      });
      return;
    }
    sendMessage({
      jsonrpc: "2.0",
      id,
      error: { code: -32601, message: `Method not found: ${method}` },
    });
  } catch (err) {
    sendMessage({
      jsonrpc: "2.0",
      id,
      result: {
        isError: true,
        content: [{ type: "text", text: err instanceof Error ? err.message : String(err) }],
      },
    });
  }
}

let buffer = Buffer.alloc(0);

function drainBuffer() {
  while (buffer.length > 0) {
    const asText = buffer.toString("utf8");
    if (asText.startsWith("Content-Length:")) {
      useContentLength = true;
      const sep = buffer.indexOf("\r\n\r\n");
      if (sep < 0) return;
      const header = buffer.subarray(0, sep).toString("utf8");
      const m = /Content-Length:\s*(\d+)/i.exec(header);
      if (!m) {
        buffer = Buffer.alloc(0);
        return;
      }
      const len = Number(m[1]);
      const bodyStart = sep + 4;
      if (buffer.length < bodyStart + len) return;
      const body = buffer.subarray(bodyStart, bodyStart + len).toString("utf8");
      buffer = buffer.subarray(bodyStart + len);
      try {
        void handleRequest(JSON.parse(body));
      } catch {
        // Ignore malformed frame.
      }
      continue;
    }

    const nl = buffer.indexOf("\n");
    if (nl < 0) return;
    const line = buffer.subarray(0, nl).toString("utf8").trim();
    buffer = buffer.subarray(nl + 1);
    if (!line) continue;
    try {
      void handleRequest(JSON.parse(line));
    } catch {
      // Ignore malformed line.
    }
  }
}

process.stdin.on("data", (chunk) => {
  buffer = Buffer.concat([buffer, chunk]);
  drainBuffer();
});
process.stdin.resume();
