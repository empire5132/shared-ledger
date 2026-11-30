import assert from "node:assert/strict";
import { it } from "node:test";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { normalizeBackup } from "../scripts/backup-format.mjs";
it("migrates text IDs and soft-deleted entry references with foreign keys enforced", () => {
  const db = new DatabaseSync(":memory:");
  try {
    db.exec("PRAGMA foreign_keys=ON");
    for (const file of ["0001_initial.sql","0002_default_names.sql","0003_currency_rate_source.sql"])
      db.exec(readFileSync(`migrations/${file}`,"utf8"));
    db.exec("INSERT INTO categories VALUES('custom-uuid','旅行',1,2,0)");
    db.exec(`INSERT INTO entries(id,request_id,payer,amount,currency,rate,category_id,category_name,shares_a,shares_b,total_cents,a_cents,b_cents,impact_cents,memo,created_at,updated_at,deleted_at)
      VALUES('entry','request','B','100','TWD','1','custom-uuid','舊名稱',1,2,10000,3333,6667,-3333,'snapshot','2026-01-01','2026-01-01','2026-01-02')`);
    const before = db.prepare("SELECT * FROM entries").get() as any;
    db.exec("BEGIN");
    db.exec(readFileSync("migrations/0004_numeric_category_ids.sql","utf8"));
    db.exec("COMMIT");
    const after = db.prepare("SELECT * FROM entries").get() as any;
    assert.equal(typeof after.category_id,"number");
    assert.deepEqual({...after,category_id:before.category_id},{...before});
    assert.equal((db.prepare("SELECT * FROM categories WHERE id=?").get(after.category_id) as any).name,"旅行");
    assert.equal((db.prepare("SELECT * FROM categories WHERE name_mode='participant_a_full'").get() as any).shares_a,1);
    assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(),[]);
    const id = (db.prepare("INSERT INTO categories(name,shares_a,shares_b) VALUES('新分類',1,1) RETURNING id").get() as any).id;
    assert.ok(id>after.category_id);
  } finally {db.close();}
});
it("upgrades old backups and retains new numeric IDs, modes and snapshots", () => {
  const old = {format:"shared-ledger-v1",settings:[{id:1}],categories:[{id:"all-a",name:"Alice 全出"},{id:"uuid",name:"旅行"}],entries:[{category_id:"uuid",category_name:"當時名稱",impact_cents:-123}]};
  const upgraded = normalizeBackup(old);
  assert.equal(upgraded.categories[0].name_mode,"participant_a_full");
  assert.equal(upgraded.entries[0].category_id,2);
  assert.equal(upgraded.entries[0].category_name,"當時名稱");
  assert.equal(upgraded.entries[0].impact_cents,-123);
  assert.deepEqual(normalizeBackup(upgraded),upgraded);
  assert.throws(()=>normalizeBackup({...old,entries:[{category_id:"missing"}]}));
});
