import { build } from "esbuild";
import { mkdir } from "node:fs/promises";
import { spawnSync } from "node:child_process";
await mkdir(".wrangler/tests", { recursive: true });
const files = ["tests/calculation.test.ts", "tests/api.test.ts", "tests/exchange-rates.test.ts", "tests/category-migration.test.ts", "tests/refresh.test.ts"];
await build({
  entryPoints: files,
  outdir: ".wrangler/tests",
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node22",
  outExtension: { ".js": ".mjs" },
});
const result = spawnSync(
  process.execPath,
  [
    "--test",
    ...files.map(
      (file) =>
        ".wrangler/tests/" + file.split("/").at(-1).replace(".ts", ".mjs"),
    ),
  ],
  { stdio: "inherit" },
);
process.exitCode = result.status ?? 1;
