import assert from "node:assert/strict";
import {
  cpSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { findSvgIconProblem } from "@getpaseo/plugin";
import { registerTsLoader, repoUrl } from "./ts-loader.mjs";

registerTsLoader();

const root = fileURLToPath(new URL("..", import.meta.url));

const CLIENT_EXTERNALS = [
  "@getpaseo/plugin",
  "@getpaseo/plugin/client",
  "@getpaseo/plugin/client/ui",
  "@tanstack/react-query",
  "react",
  "react/jsx-runtime",
  "react-native",
  "zod",
];

const SERVER_EXTERNALS = [
  "@getpaseo/plugin",
  "@getpaseo/plugin/server",
  "@getpaseo/plugin/server/acp",
  "@getpaseo/plugin/server/provider",
  "@getpaseo/plugin/server/usage",
  "zod",
  "node:*",
];

function collectFiles(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    const st = statSync(full);
    if (st.isDirectory()) collectFiles(full, out);
    else out.push(full);
  }
  return out;
}

test("manifest and OVERVIEW files follow Paseo publishing contract", () => {
  const manifest = JSON.parse(readFileSync(join(root, "paseo-plugin.json"), "utf8"));
  assert.equal(manifest.id, "paseo-moonphase");
  assert.ok(manifest.name && manifest.description);
  assert.ok(manifest.translations?.["zh-CN"]?.name);
  assert.ok(manifest.media?.length && manifest.translations["zh-CN"].media?.length);
  for (const path of [manifest.icon, ...manifest.media, ...manifest.translations["zh-CN"].media]) {
    assert.match(path, /^docs\/preview\/[\w-]+\.png$/);
    assert.equal(readFileSync(join(root, path)).subarray(1, 4).toString(), "PNG");
  }
  assert.match(manifest.requirements?.paseo ?? "", /^>=\d+\.\d+\.\d+/);

  for (const doc of ["OVERVIEW.md", "OVERVIEW.zh-CN.md"]) {
    const text = readFileSync(join(root, doc), "utf8");
    assert.ok(text.length > 100);
    assert.equal(/\b(?:paseo plugin add|npm install|npm i)\b/i.test(text), false, `${doc} must not contain install commands`);
  }
});

test("clean store checkout (without node_modules) compiles both client and server bundles strictly within Paseo boundaries", async () => {
  const stage = mkdtempSync(join(tmpdir(), "paseo-moonphase-stage-"));
  try {
    for (const item of [
      "paseo-plugin.json",
      "index.client.tsx",
      "index.server.ts",
      "client",
      "server",
      "shared",
    ]) {
      cpSync(join(root, item), join(stage, item), { recursive: true });
    }

    const clientOut = await build({
      absWorkingDir: stage,
      entryPoints: ["index.client.tsx"],
      bundle: true,
      write: false,
      format: "esm",
      platform: "neutral",
      target: "es2020",
      supported: { "async-await": false },
      jsx: "automatic",
      external: CLIENT_EXTERNALS,
      metafile: true,
    });

    assert.equal(clientOut.errors.length, 0);
    const clientCode = clientOut.outputFiles[0].text;
    assert.ok(clientCode.length > 1000);
    assert.equal(/["']node:/.test(clientCode), false, "Client bundle must never import node:*");
    assert.equal(/@getpaseo\/plugin\/server/.test(clientCode), false, "Client bundle must never import server SDK");
    assert.equal(/@getpaseo\/client/.test(clientCode), false, "Client bundle must never import @getpaseo/client");
    for (const inputPath of Object.keys(clientOut.metafile.inputs)) {
      assert.equal(
        inputPath.startsWith("server/"),
        false,
        `Client bundle must not include server module: ${inputPath}`,
      );
    }

    const serverOut = await build({
      absWorkingDir: stage,
      entryPoints: ["index.server.ts"],
      bundle: true,
      write: false,
      format: "esm",
      platform: "node",
      target: "node20",
      external: SERVER_EXTERNALS,
      metafile: true,
    });

    assert.equal(serverOut.errors.length, 0);
    const serverCode = serverOut.outputFiles[0].text;
    assert.ok(serverCode.length > 1000);
    assert.equal(/from\s+["']react(-native)?["']/.test(serverCode), false, "Server bundle must never import react/react-native");
    assert.equal(/@getpaseo\/plugin\/client/.test(serverCode), false, "Server bundle must never import client SDK");
    assert.equal(/@getpaseo\/client/.test(serverCode), false, "Server bundle must never import @getpaseo/client");
    for (const inputPath of Object.keys(serverOut.metafile.inputs)) {
      assert.equal(
        inputPath.startsWith("client/"),
        false,
        `Server bundle must not include client module: ${inputPath}`,
      );
    }
  } finally {
    rmSync(stage, { recursive: true, force: true });
  }
});

test("client/ files outside client/web.ts contain zero HTML tags, DOM globals, className, or onClick", () => {
  const domLeakRe =
    /document\.|window\.|localStorage|navigator\.|<(div|span|p|a|button|input|textarea|select|option|form|label|img|svg|path|canvas|video|audio|ul|ol|li|h[1-6]|table|thead|tbody|tr|td|th|section|article|header|footer|main|nav|aside|pre|code|strong|em|br|hr)[ />]|<\/[a-z]+>|className=|onClick=/;

  const clientFiles = collectFiles(join(root, "client"));
  for (const file of clientFiles) {
    const normalized = file.replace(/\\/g, "/");
    if (normalized.endsWith("/client/web.ts") || normalized.endsWith("/client/icons.ts")) {
      continue;
    }
    const content = readFileSync(file, "utf8");
    const match = domLeakRe.exec(content);
    assert.equal(match, null, `DOM/HTML leak found in ${normalized}: ${match?.[0]}`);
  }
});

test("all inline SVG icons pass Paseo findSvgIconProblem validation", async () => {
  const iconsMod = await import(repoUrl("client/icons.ts"));
  assert.equal(findSvgIconProblem(iconsMod.MOONPHASE_SVG_ICON.svg), null);
  assert.equal(findSvgIconProblem(iconsMod.MOONPHASE_ORBIT_EMBLEM.svg), null);
  assert.equal(findSvgIconProblem(iconsMod.SORT_DESC_ICON.svg), null);
  assert.equal(findSvgIconProblem(iconsMod.SORT_ASC_ICON.svg), null);
  for (const [phase, icon] of Object.entries(iconsMod.PHASE_SVG_ICONS)) {
    assert.equal(
      findSvgIconProblem(icon.svg),
      null,
      `Phase icon ${phase} failed Paseo SVG validation`,
    );
  }
  for (const [phase, icon] of Object.entries(iconsMod.PHASE_DIAL_ICONS)) {
    assert.equal(
      findSvgIconProblem(icon.svg),
      null,
      `Phase dial icon ${phase} failed Paseo SVG validation`,
    );
  }
  for (const [kind, icon] of Object.entries(iconsMod.EVENT_NODE_ICONS)) {
    assert.equal(
      findSvgIconProblem(icon.svg),
      null,
      `Event node icon ${kind} failed Paseo SVG validation`,
    );
  }
});
