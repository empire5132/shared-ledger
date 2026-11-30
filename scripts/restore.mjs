import { readFileSync, writeFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { normalizeBackup } from "./backup-format.mjs";
const file = process.argv[2];
if (!file || !process.argv.includes("--replace-local"))
  throw Error(
    "Usage: pnpm restore backup.json --replace-local (replaces LOCAL ledger; never remote)",
  );
const backup = normalizeBackup(JSON.parse(readFileSync(file, "utf8")));
const columns = {
  settings: ["id", "name_a", "name_b", "opening_cents", "opening_at"],
  categories: ["id", "name", "shares_a", "shares_b", "active", "name_mode"],
  currencies: ["code", "name", "rate", "active", "rate_source", "rate_date", "rate_fetched_at"],
  entries: [
    "id",
    "request_id",
    "payer",
    "amount",
    "currency",
    "rate",
    "category_id",
    "category_name",
    "shares_a",
    "shares_b",
    "total_cents",
    "a_cents",
    "b_cents",
    "impact_cents",
    "memo",
    "created_at",
    "updated_at",
    "deleted_at",
    "version",
  ],
};
const quote = (v) =>
  v == null
    ? "NULL"
    : typeof v === "number"
      ? Number.isSafeInteger(v)
        ? String(v)
        : (() => {
            throw Error("Invalid numeric data");
          })()
      : "'" + String(v).replaceAll("'", "''") + "'";
let sql =
  "DELETE FROM sessions; DELETE FROM entries; DELETE FROM categories; DELETE FROM currencies; DELETE FROM settings;\n";
for (const [table, keys] of Object.entries(columns)) {
  if (!Array.isArray(backup[table])) throw Error("Missing " + table);
  for (const row of backup[table])
    sql += `INSERT INTO ${table}(${keys.join(",")}) VALUES(${keys.map((k) => quote(row[k])).join(",")});\n`;
}
const temp = mkdtempSync(join(tmpdir(), "ledger-restore-"));
try {
  const target = join(temp, "restore.sql");
  writeFileSync(target, sql, { mode: 0o600 });
  const result = spawnSync(
    "wrangler",
    ["d1", "execute", "DB", "--local", "--file", target],
    { stdio: "inherit", shell: false },
  );
  if (result.status !== 0)
    throw Error("Restore failed. Review local database before use.");
} finally {
  rmSync(temp, { recursive: true, force: true });
}
