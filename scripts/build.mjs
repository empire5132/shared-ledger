import { build } from "esbuild";
import { mkdir, readFile, writeFile } from "node:fs/promises";
await mkdir("src/generated", { recursive: true });
const client = await build({
  entryPoints: ["src/client/app.ts"],
  bundle: true,
  write: false,
  format: "esm",
  target: "es2022",
});
const assets = {
  "/app.js": {
    type: "text/javascript; charset=utf-8",
    body: client.outputFiles[0].text,
  },
};
for (const name of [
  "index.html",
  "records.html",
  "settings.html",
  "styles.css",
])
  assets["/" + name] = {
    type: name.endsWith(".css")
      ? "text/css; charset=utf-8"
      : "text/html; charset=utf-8",
    body: await readFile("public/" + name, "utf8"),
  };
assets["/"] = assets["/index.html"];
await writeFile(
  "src/generated/assets.ts",
  "export const assets: Record<string,{type:string;body:string}> = " +
    JSON.stringify(assets) +
    ";\n",
);
await build({
  entryPoints: ["src/server/index.ts"],
  outfile: "dist/server/index.js",
  bundle: true,
  format: "esm",
  platform: "browser",
  target: "es2022",
});
console.log(
  "Built client assets and Sites-compatible Worker: dist/server/index.js",
);
