import { spawnSync } from "node:child_process";

const res = spawnSync(
  process.execPath,
  ["--test", "tests/ui-browser.test.mjs"],
  {
    stdio: "inherit",
    env: { ...process.env, MOONPHASE_SHOTS: "1" },
  },
);
process.exit(res.status ?? 1);
