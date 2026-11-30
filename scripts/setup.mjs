import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { randomBytes, pbkdf2Sync } from "node:crypto";
import { createInterface } from "node:readline/promises";
function hash(password) {
  const salt = randomBytes(16).toString("hex");
  return `${salt}:${pbkdf2Sync(password, salt, 100000, 32, "sha256").toString("hex")}`;
}
if (process.argv.includes("--password")) {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const password = await rl.question(
    "New LOCAL password (input visible; do not screen-share): ",
  );
  rl.close();
  if (!existsSync(".dev.vars")) throw Error("Run npm run setup first.");
  writeFileSync(
    ".dev.vars",
    readFileSync(".dev.vars", "utf8").replace(
      /^EDIT_PASSWORD_HASH=.*$/m,
      `EDIT_PASSWORD_HASH=${hash(password)}`,
    ),
    { mode: 0o600 },
  );
  console.log(
    "Local password changed. Existing sessions will be rejected. Restart dev server.",
  );
} else if (!existsSync(".dev.vars")) {
  const password = randomBytes(18).toString("base64url");
  writeFileSync(
    ".dev.vars",
    `APP_ORIGIN=http://localhost:8787\nEDIT_PASSWORD_HASH=${hash(password)}\nSESSION_SECRET=${randomBytes(32).toString("hex")}\nSESSION_TTL_DAYS=30\nMCP_EDITOR_ID=\n`,
    { mode: 0o600 },
  );
  console.log(`Local development password (shown once): ${password}`);
  console.log(
    "Saved only its hash in .dev.vars. Use npm run password to change it.",
  );
} else console.log("Existing .dev.vars preserved.");
