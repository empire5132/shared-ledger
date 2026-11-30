import { getPlatformProxy } from "wrangler";
import { readFileSync, readdirSync } from "node:fs";
import { pbkdf2Sync, randomBytes } from "node:crypto";
import assert from "node:assert/strict";
import worker from "../dist/server/index.js";

// Real local D1 runtime, isolated from the user's persisted .wrangler/state.
const proxy = await getPlatformProxy({
  configPath: "wrangler.jsonc",
  persist: false,
});
try {
  const password = randomBytes(18).toString("hex"),
    salt = randomBytes(16).toString("hex");
  const env = {
    ...proxy.env,
    APP_ORIGIN: "http://localhost:8787",
    EDIT_PASSWORD_HASH:
      salt +
      ":" +
      pbkdf2Sync(password, salt, 100000, 32, "sha256").toString("hex"),
    SESSION_SECRET: randomBytes(32).toString("hex"),
  };
  const migrationDirectory = process.argv.includes("--sites") ? "drizzle" : "migrations";
  const statements = readdirSync(migrationDirectory).filter(f => f.endsWith(".sql")).sort().map(f => readFileSync(migrationDirectory + "/" + f, "utf8")).join("\n")
    .replace(/--[^\n]*/g, "")
    .split(";")
    .map((s) => s.trim())
    .filter(Boolean);
  await env.DB.batch(statements.map((sql) => env.DB.prepare(sql)));
  let cookie = "";
  async function call(path, method = "GET", data) {
    return worker.fetch(
      new Request("http://localhost:8787/api/" + path, {
        method,
        headers: {
          Origin: env.APP_ORIGIN,
          Cookie: cookie,
          "Content-Type": "application/json",
        },
        body: data ? JSON.stringify(data) : undefined,
      }),
      env,
    );
  }
  const login = await call("session", "POST", { password });
  assert.equal(login.status, 200);
  cookie = login.headers.get("Set-Cookie").split(";")[0];
  const created = await call("entries", "POST", {
    request_id: crypto.randomUUID(),
    payer: "A",
    amount: "3000",
    currency: "TWD",
    category_id: 3,
    memo: "isolated-runtime-test",
  });
  assert.equal(created.status, 201);
  const before = await (await call("state")).json();
  assert.equal(before.cents, 200000);
  assert.equal(
    (
      await call("categories/3", "PATCH", {
        name: "changed",
        shares_a: 9,
        shares_b: 1,
      })
    ).status,
    200,
  );
  assert.equal((await (await call("state")).json()).cents, before.cents);
  const [entry] = await (await call("entries")).json();
  assert.equal(entry.shares_a, 1);
  assert.equal(entry.shares_b, 2);
  assert.equal(
    (await call("entries/" + entry.id, "PATCH", { amount: "6000", version: 1 }))
      .status,
    200,
  );
  assert.equal((await (await call("state")).json()).cents, 400000);
  assert.equal(
    (await call("entries/" + entry.id, "DELETE", { version: 2 })).status,
    200,
  );
  assert.equal((await (await call("state")).json()).cents, 0);
  console.log(
    "Real D1 smoke test passed: login, create, snapshot, edit, delete, balance. User data unchanged.",
  );
} finally {
  await proxy.dispose();
}
