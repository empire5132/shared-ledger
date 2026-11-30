import assert from "node:assert/strict";
import { beforeEach, afterEach, describe, it, mock } from "node:test";
import { DatabaseSync } from "node:sqlite";
import { readFileSync, readdirSync } from "node:fs";
import { pbkdf2Sync } from "node:crypto";
import worker from "../src/server/index";

// Runs the actual handlers and SQL against SQLite, using the subset of D1 the app uses.
let db: DatabaseSync, env: any;
const password = "test-password-123";
let auth = "";
function statement(sql: string, values: any[] = []): any {
  return {
    bind: (...v: any[]) => statement(sql, v),
    first: async () => db.prepare(sql).get(...values) ?? null,
    all: async () => ({ results: db.prepare(sql).all(...values) }),
    run: async () => ({
      meta: { changes: Number(db.prepare(sql).run(...values).changes) },
    }),
  };
}
async function request(
  path: string,
  method = "GET",
  data?: any,
  origin = "http://localhost:8787",
  cookie = auth,
) {
  return worker.fetch(
    new Request("http://localhost:8787" + path, {
      method,
      headers: {
        Origin: origin,
        Cookie: cookie,
        "Content-Type": "application/json",
      },
      body: data ? JSON.stringify(data) : undefined,
    }),
    env,
  );
}
async function login() {
  const r = await request("/api/session", "POST", { password });
  assert.equal(r.status, 200);
  auth = r.headers.get("Set-Cookie")!.split(";")[0];
}
beforeEach(() => {
  auth = "";
  db = new DatabaseSync(":memory:");
  db.exec(readFileSync("migrations/0001_initial.sql", "utf8"));
  db.exec(readFileSync("migrations/0002_default_names.sql", "utf8"));
  db.exec(readFileSync("migrations/0003_currency_rate_source.sql", "utf8"));
  db.exec(readFileSync("migrations/0004_numeric_category_ids.sql", "utf8"));
  const salt = "fixed-test-salt";
  env = {
    DB: {
      prepare: statement,
      batch: async (items: any[]) => {
        db.exec("BEGIN");
        try {
          const results = [];
          for (const s of items) results.push(await s.run());
          db.exec("COMMIT");
          return results;
        } catch (e) {
          db.exec("ROLLBACK");
          throw e;
        }
      },
    },
    APP_ORIGIN: "http://localhost:8787",
    EDIT_PASSWORD_HASH:
      salt +
      ":" +
      pbkdf2Sync(password, salt, 100000, 32, "sha256").toString("hex"),
    SESSION_SECRET: "test-session-secret",
    SESSION_TTL_DAYS: "30",
  };
});
afterEach(() => { mock.restoreAll(); db.close(); });
const input = () => ({
  request_id: crypto.randomUUID(),
  payer: "A",
  amount: "3000",
  currency: "TWD",
  category_id: 3,
  memo: "test",
});
describe("ledger API", () => {
  it("initializes a schema-only Sites database once without overwriting settings", async () => {
    db.close();
    db = new DatabaseSync(":memory:");
    db.exec("PRAGMA foreign_keys=ON");
    for (const file of readdirSync('drizzle').filter(f=>f.endsWith('.sql')).sort()) db.exec(readFileSync('drizzle/'+file,'utf8'));
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM settings').get()!.n,0);
    const state = await (await request('/api/state')).json() as any;
    assert.equal(state.settings.name_a,'Alice');
    assert.equal(state.cents,0);
    assert.equal(state.categories.length,3);
    assert.ok(state.categories.every((category:any)=>category.name_mode === "custom"));
    await login();
    await request('/api/settings','PATCH',{name_a:'Alex',name_b:'Sam'});
    const category = await (await request('/api/categories','POST',{name:'交通',shares_a:1,shares_b:1})).json() as any;
    assert.equal((await request('/api/entries','POST',{...input(),category_id:category.id})).status,201);
    const again = await (await request('/api/state')).json() as any;
    assert.equal(again.settings.name_a,'Alex');
    assert.equal(again.categories.length,4);
    assert.equal(again.cents,150000);
    assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
  });
  it("allocates increasing numeric category IDs and normalizes browser form IDs", async () => {
    await login();
    const create = () => request("/api/categories", "POST", {name:"新增分類", shares_a:1, shares_b:2});
    const first = await (await create()).json() as any;
    assert.equal(typeof first.id,"number");
    db.prepare("DELETE FROM categories WHERE id=?").run(first.id);
    const second = await (await create()).json() as any;
    assert.ok(second.id > first.id);
    assert.equal((await request("/api/entries", "POST", {...input(),category_id:String(second.id)})).status,201);
    const [entry] = await (await request("/api/entries")).json() as any[];
    await request(`/api/categories/${second.id}`,"PATCH",{name:"調整分類",shares_a:9,shares_b:1,active:false});
    assert.equal((await request(`/api/entries/${entry.id}`,"PATCH",{category_id:String(second.id),amount:"6000",version:1})).status,200);
    const [edited] = await (await request("/api/entries")).json() as any[];
    assert.equal(edited.shares_a,1);
    assert.equal(edited.shares_b,2);
    assert.equal(edited.category_name,"新增分類");
    assert.equal((await request("/api/entries","POST",{...input(),category_id:"rent"})).status,400);
    assert.equal((await request("/api/backup")).status,200);
    assert.equal(((await (await request("/api/backup")).json()) as any).format,"shared-ledger-v2");
  });
  it("refreshes only active supported currencies after unlocking and preserves snapshots", async () => {
    const upstream = mock.method(globalThis, "fetch", async () => Response.json(JSON.parse(readFileSync("tests/fixtures/cbc-rates.json", "utf8"))));
    assert.equal((await request("/api/currencies/refresh", "POST", {})).status, 401);
    assert.equal(upstream.mock.callCount(), 0);
    await login();
    await request("/api/entries", "POST", {...input(), currency:"JPY"});
    await request("/api/currencies", "POST", {code:"XYZ",name:"unsupported",rate:"5"});
    db.exec("INSERT INTO currencies(code,name,rate,active) VALUES('GBP','pound','42',0)");
    const before = await (await request("/api/state")).json() as any;
    const entriesBefore = await (await request("/api/entries")).json();
    const response = await request("/api/currencies/refresh", "POST", {});
    assert.equal(response.status, 200);
    const result = await response.json() as any;
    assert.deepEqual(result.updated.sort(), ["JPY","USD"]);
    assert.deepEqual(result.skipped, ["XYZ"]);
    const after = await (await request("/api/state")).json() as any;
    assert.equal(after.cents, before.cents);
    assert.deepEqual(await (await request("/api/entries")).json(),entriesBefore);
    assert.equal(after.currencies.find((c:any)=>c.code==='JPY').rate,'0.2');
    assert.equal(after.currencies.find((c:any)=>c.code==='JPY').rate_date,'2026-01-02');
    assert.equal(after.currencies.find((c:any)=>c.code==='XYZ').rate,'5');
    assert.equal(after.currencies.find((c:any)=>c.code==='GBP').rate,'42');
    assert.equal(after.currencies.find((c:any)=>c.code==='TWD').rate,'1');
    await request("/api/currencies", "POST", {code:"JPY",name:"日圓",rate:"0.25"});
    const manual = db.prepare("SELECT * FROM currencies WHERE code='JPY'").get() as any;
    assert.equal(manual.rate_source,'manual');
    assert.equal(manual.rate_date,null);
    assert.equal(manual.rate_fetched_at,null);
  });
  it("keeps all currency values on upstream failure or invalid response", async () => {
    await login();
    const before = await (await request("/api/state")).json() as any;
    const upstream = mock.method(globalThis, "fetch", async () => { throw Error("offline"); });
    assert.equal((await request("/api/currencies/refresh", "POST", {})).status,502);
    upstream.mock.mockImplementation(async () => Response.json({invalid:true}));
    assert.equal((await request("/api/currencies/refresh", "POST", {})).status,502);
    assert.deepEqual((await (await request("/api/state")).json() as any).currencies,before.currencies);
  });

  it("updates default full-payment labels with participant names without rewriting history", async () => {
    await login();
    await request("/api/entries", "POST", {...input(),category_id:4});
    const before = (await (await request("/api/entries")).json() as any[])[0];
    await request("/api/settings", "PATCH", {name_a:"Alice Updated",name_b:"Bob Updated"});
    let state = await (await request("/api/state")).json() as any;
    assert.equal(state.categories.find((c:any)=>c.id===4).name,"Alice Updated 全出");
    assert.equal(state.categories.find((c:any)=>c.id===5).name,"Bob Updated 全出");
    assert.equal((await (await request('/api/entries')).json() as any[])[0].category_name,before.category_name);
    await request('/api/categories/4','PATCH',{name:'Alice Updated 全出',shares_a:1,shares_b:0});
    await request('/api/settings','PATCH',{name_a:'Alice Updated Again',name_b:'Bob Updated Again'});
    state = await (await request('/api/state')).json() as any;
    assert.equal(state.categories.find((c:any)=>c.id===4).name,'Alice Updated Again 全出');
    await request('/api/entries','POST',{...input(),category_id:5});
    const latest = await (await request('/api/entries')).json() as any[];
    assert.ok(latest.some(e=>e.category_name==='Bob Updated Again 全出'));
  });
  it("preserves custom full-payment category names on participant rename", async () => {
    await login();
    await request('/api/categories/4','PATCH',{name:'個人用品',shares_a:1,shares_b:0});
    await request('/api/settings','PATCH',{name_a:'Alice Updated',name_b:'Bob Updated'});
    const state = await (await request('/api/state')).json() as any;
    assert.equal(state.categories.find((c:any)=>c.id===4).name,'個人用品');
  });
  it("allows public reads but denies anonymous or cross-origin writes", async () => {
    assert.equal((await request("/api/state")).status, 200);
    assert.equal((await request("/api/entries", "POST", input())).status, 401);
    await login();
    assert.equal(
      (await request("/api/entries", "POST", input(), "https://other.test"))
        .status,
      403,
    );
  });
  it("preserves original balance and snapshots after category and rate changes", async () => {
    await login();
    const data = { ...input(), amount: "4000", currency: "JPY" };
    assert.equal((await request("/api/entries", "POST", data)).status, 201);
    const before = (await (await request("/api/state")).json()) as any;
    await request("/api/categories/3", "PATCH", {
      name: "New rent",
      shares_a: 9,
      shares_b: 1,
    });
    await request("/api/currencies", "POST", {
      code: "JPY",
      name: "日圓",
      rate: "0.5",
    });
    const after = (await (await request("/api/state")).json()) as any;
    assert.equal(after.cents, before.cents);
    const row = ((await (await request("/api/entries")).json()) as any[])[0];
    assert.equal(row.category_name, "房租");
    assert.equal(row.shares_a, 1);
    assert.equal(row.shares_b, 2);
    assert.equal(row.rate, "0.22");
    assert.equal(row.total_cents, 88000);
  });
  it("deduplicates concurrent retries and protects against stale edits", async () => {
    await login();
    const data = input();
    const results = await Promise.all([
      request("/api/entries", "POST", data),
      request("/api/entries", "POST", data),
    ]);
    assert.equal(
      results.every((r) => r.status === 201),
      true,
    );
    const rows = (await (await request("/api/entries")).json()) as any[];
    assert.equal(rows.length, 1);
    const row = rows[0];
    assert.equal(
      (
        await request("/api/entries/" + row.id, "PATCH", {
          amount: "6000",
          version: 1,
        })
      ).status,
      200,
    );
    assert.equal(
      (
        await request("/api/entries/" + row.id, "PATCH", {
          amount: "9000",
          version: 1,
        })
      ).status,
      409,
    );
    assert.equal(
      (await request("/api/entries/" + row.id, "DELETE", { version: 1 }))
        .status,
      409,
    );
    assert.equal(
      (await request("/api/entries/" + row.id, "DELETE", { version: 2 }))
        .status,
      200,
    );
    assert.equal(
      ((await (await request("/api/state")).json()) as any).cents,
      0,
    );
  });
  it("keeps created_at and original shares when editing an amount", async () => {
    await login();
    await request("/api/entries", "POST", input());
    const old = ((await (await request("/api/entries")).json()) as any[])[0];
    await request("/api/categories/3", "PATCH", {
      name: "Changed",
      shares_a: 1,
      shares_b: 0,
    });
    await request("/api/entries/" + old.id, "PATCH", {
      amount: "6000",
      version: 1,
    });
    const row = ((await (await request("/api/entries")).json()) as any[])[0];
    assert.equal(row.created_at, old.created_at);
    assert.equal(row.a_cents, 200000);
    assert.equal(row.b_cents, 400000);
  });
  it("includes older entries in balance and exports but excludes them from recent list", async () => {
    await login();
    await request("/api/entries", "POST", input());
    db.exec("UPDATE entries SET created_at='2020-01-01T00:00:00.000Z'");
    assert.deepEqual(await (await request("/api/entries?days=30")).json(), []);
    assert.equal(
      ((await (await request("/api/state")).json()) as any).cents,
      200000,
    );
    const backup = (await (await request("/api/backup")).json()) as any;
    assert.equal(backup.entries.length, 1);
    assert.equal(backup.sessions, undefined);
  });
  it("sets opening once before entries and handles repayment", async () => {
    await login();
    assert.equal(
      (await request("/api/opening", "POST", { opening_cents: -100000 }))
        .status,
      200,
    );
    await request("/api/entries", "POST", {
      ...input(),
      amount: "1000",
      category_id: 5,
    });
    assert.equal(
      ((await (await request("/api/state")).json()) as any).cents,
      0,
    );
    assert.equal(
      (await request("/api/opening", "POST", { opening_cents: 0 })).status,
      409,
    );
  });
  it("revokes sessions after password changes and logout", async () => {
    await login();
    const original = env.EDIT_PASSWORD_HASH;
    env.EDIT_PASSWORD_HASH = "different:hash";
    assert.equal(
      ((await (await request("/api/state")).json()) as any).editable,
      false,
    );
    env.EDIT_PASSWORD_HASH = original;
    await request("/api/logout", "POST", {});
    assert.equal((await request("/api/entries", "POST", input())).status, 401);
  });
  it("returns validation errors as 400 but hides unexpected failures regardless of their wording", async () => {
    await login();
    for (const data of [{ ...input(), amount: "NaN" }, { ...input(), payer: "X" }]) {
      assert.equal((await request("/api/entries", "POST", data)).status, 400);
    }
    assert.equal((await request("/api/categories", "POST", { name: "invalid", shares_a: 0, shares_b: 0 })).status, 400);
    mock.method(console, "error", () => {});
    mock.method(env.DB, "prepare", () => { throw Error("資料庫金額欄位錯誤，不應回傳訪客"); });
    const failed = await request("/api/state");
    assert.equal(failed.status, 500);
    assert.deepEqual(await failed.json(), { error: "服務暫時無法完成操作，請稍後重試。" });
  });
  it("uses shared validation in authenticated MCP writes and advertises matching limits", async () => {
    env.SITES_MCP_ENABLED = "true";
    env.MCP_EDITOR_ID = "test-owner";
    const call = async (method: string, params?: object) => (await worker.fetch(new Request("http://localhost:8787/mcp", {
      method: "POST", headers: { "oai-authenticated-user-id": "test-owner" },
      body: JSON.stringify({ id: 1, method, params }),
    }), env)).json() as Promise<any>;
    const tools = await call("tools/list");
    const schema = tools.result.tools.find((tool: any) => tool.name === "save_entry").inputSchema;
    assert.equal(schema.properties.memo.maxLength, 500);
    const invalid = await call("tools/call", { name: "save_entry", arguments: { ...input(), amount: "NaN" } });
    assert.equal(invalid.result.isError, true);
    const saved = await call("tools/call", { name: "save_entry", arguments: input() });
    assert.ok(JSON.parse(saved.result.content[0].text).id);
    const malformed = await call("tools/call", { name: "save_entry", arguments: [] });
    assert.equal(malformed.result.isError, true);
  });
  it("limits password guesses and rejects forged local MCP identities", async () => {
    for (let i = 0; i < 10; i++)
      assert.equal(
        (await request("/api/session", "POST", { password: "wrong" })).status,
        401,
      );
    assert.equal(
      (await request("/api/session", "POST", { password })).status,
      429,
    );
    assert.equal(
      (
        await worker.fetch(
          new Request("http://localhost:8787/mcp", {
            method: "POST",
            headers: { "oai-authenticated-user-id": "forged" },
            body: "{}",
          }),
          env,
        )
      ).status,
      401,
    );
  });
});
