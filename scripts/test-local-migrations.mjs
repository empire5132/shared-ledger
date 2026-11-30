import {getPlatformProxy} from 'wrangler';
import {mkdtempSync,readFileSync,readdirSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import assert from 'node:assert/strict';
import worker from '../dist/server/index.js';
const directory=mkdtempSync(join(tmpdir(),'ledger-migration-check-'));
const tables=['settings','categories','currencies','entries'];
async function withDB(path,work) {
  const proxy=await getPlatformProxy({configPath:'wrangler.jsonc',persist:{path:join(path,'v3')}});
  try{return await work(proxy.env.DB);}finally{await proxy.dispose();}
}
function migrate(path) {
  const r=spawnSync(process.execPath,['scripts/migrate-local.mjs','--persist-to',path],{encoding:'utf8',env:{...process.env,WRANGLER_SEND_METRICS:'false'}});
  assert.equal(r.status,0,r.stderr+'\n'+r.stdout);
}
async function snapshot(db) {
  return Object.fromEntries(await Promise.all(tables.map(async table=>[table,(await db.prepare(`SELECT * FROM ${table} ORDER BY rowid`).all()).results])));
}
try {
  const fresh=join(directory,'fresh');
  migrate(fresh);
  const initial=await withDB(fresh,async db=>{
    const response=await worker.fetch(new Request('http://localhost/api/state'),{DB:db});
    assert.equal(response.status,200);
    const state=await response.json();
    assert.equal(state.categories.length,3);
    assert.equal(state.cents,0);
    await db.prepare("INSERT INTO categories(name,shares_a,shares_b,name_mode) VALUES('保留的全出分類',1,0,'participant_a_full')").run();
    return snapshot(db);
  });
  migrate(fresh);
  await withDB(fresh,async db=>assert.deepEqual(await snapshot(db),initial));

  const legacy=join(directory,'legacy');
  const before=await withDB(legacy,async db=>{
    const sql=readdirSync('migrations').filter(f=>f.endsWith('.sql')).sort().map(f=>readFileSync('migrations/'+f,'utf8')).join('\n');
    await db.batch(sql.replace(/--[^\n]*/g,'').split(';').map(s=>s.trim()).filter(Boolean).map(s=>db.prepare(s)));
    await db.prepare('CREATE TABLE d1_migrations(id INTEGER PRIMARY KEY AUTOINCREMENT,name TEXT UNIQUE,applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP)').run();
    await db.prepare("INSERT INTO d1_migrations(name) VALUES('0001_initial.sql'),('0002_default_names.sql'),('0003_currency_rate_source.sql'),('0004_numeric_category_ids.sql')").run();
    await db.prepare("UPDATE settings SET name_a='Alex',opening_cents=12345 WHERE id=1").run();
    await db.prepare("INSERT INTO entries(id,request_id,payer,amount,currency,rate,category_id,category_name,shares_a,shares_b,total_cents,a_cents,b_cents,impact_cents,memo,created_at,updated_at) VALUES('legacy-entry','legacy-request','A','100','TWD','1',5,'歷史名稱',0,1,10000,0,10000,10000,'保留測試','2026-01-01','2026-01-01')").run();
    return snapshot(db);
  });
  migrate(legacy);
  migrate(legacy);
  await withDB(legacy,async db=>{
    assert.deepEqual(await snapshot(db),before);
    assert.deepEqual((await db.prepare('PRAGMA foreign_key_check').all()).results,[]);
  });
  console.log('Local migration checks passed: shared fresh schema/seed, legacy bridge and repeated runs preserve all application rows.');
}finally{rmSync(directory,{recursive:true,force:true});}
