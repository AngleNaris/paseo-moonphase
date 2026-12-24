import assert from "node:assert/strict";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { build } from "esbuild";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const root = fileURLToPath(new URL("..", import.meta.url));
const bundle = await build({
  stdin: { contents: 'export * from "./client/sidebar-badges"; export { publishMoonphaseEvent } from "./client/store";', resolveDir: root },
  platform: "node", format: "cjs", bundle: true, packages: "external", write: false,
});
const mod = { exports: {} };
new Function("require", "module", "exports", bundle.outputFiles[0].text)(createRequire(import.meta.url), mod, mod.exports);
const { registerSidebarBadges, publishMoonphaseEvent } = mod.exports;

test("custom sidebar shares reads, matches nested roots, updates live and releases on unload", async t => {
  const parent = { id:"p", paseoProjectId:"one", rootPath:"C:/p", tracked:true, progress:30, phase:"first_quarter" };
  const child = { ...parent, id:"c", paseoProjectId:"two", rootPath:"C:/p/sub", progress:85 };
  const target = { projectId:"one", directory:"C:/p/sub/src", projectRootPath:"C:/p" };
  let reads = 0, enabled = true, offline = false;
  const dispose = registerSidebarBadges("test", { async rpc(contract) {
    if (offline) throw Error("offline");
    if (contract.name === "settings.moonphase-settings.read") return { status:"ready", values:{ showRowBadge:enabled } };
    assert.equal(contract.name, "moonphase.state.get");
    reads++;
    return { projects:[parent, { ...child }], milestones:[], entries:[] };
  } });
  t.after(dispose);
  const provider = globalThis[Symbol.for("paseo-moonphase.sidebar.v1")].hosts.get("test");
  assert.equal(reads, 0);
  const release = provider.subscribe(() => {});
  const releaseOther = provider.subscribe(() => {});
  await delay(0);
  assert.equal(reads, 1);
  assert.equal(provider.lookup(target, true).label, "85%");
  assert.equal(provider.lookup({ ...target, directory:"C:/p/submarine" }, true).label, "30%");
  const update = async () => {
    for (let seq = 1; seq <= 8; seq++) publishMoonphaseEvent("test", { type:"updated", seq });
    await delay(240);
  };
  child.progress = 100;
  await update();
  assert.equal(reads, 2);
  assert.equal(provider.lookup(target, false).label, "Plan complete");
  child.tracked = false;
  await update();
  assert.equal(provider.lookup(target, true), null);
  enabled = false;
  await update();
  assert.equal(provider.lookup, null);
  enabled = true;
  offline = true;
  await update();
  assert.equal(provider.lookup, null);
  offline = false;
  releaseOther();
  await update();
  assert.ok(provider.lookup);
  release();
  assert.equal(provider.lookup, null);
  const before = reads;
  await update();
  assert.equal(reads, before);
});
