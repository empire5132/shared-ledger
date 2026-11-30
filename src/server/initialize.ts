import type { Env } from './auth';
// Data initialization is separate from schema migrations. The settings row is
// inserted last as the marker; D1 batch is atomic, so retries cannot duplicate seeds.
export async function ensureLedger(env: Env) {
  if (await env.DB.prepare('SELECT id FROM settings WHERE id=1').first()) return;
  const absent=' WHERE NOT EXISTS (SELECT 1 FROM settings WHERE id=1)';
  const statements = [
    ...[
      ['餐飲',1,1,'custom'],['日用品',1,1,'custom'],['房租',1,2,'custom'],
      ['Alice 全出',1,0,'participant_a_full'],['Bob 全出',0,1,'participant_b_full'],
    ].map(([name,a,b,mode])=>env.DB.prepare('INSERT INTO categories(name,shares_a,shares_b,name_mode) SELECT ?,?,?,?'+absent).bind(name,a,b,mode)),
    ...[['TWD','新台幣','1'],['JPY','日圓','0.22'],['USD','美元','32']].map(([code,name,rate])=>env.DB.prepare("INSERT INTO currencies(code,name,rate,rate_source) SELECT ?,?,?,'manual'"+absent).bind(code,name,rate)),
    env.DB.prepare("INSERT INTO settings(id,name_a,name_b,opening_cents,opening_at) SELECT 1,'Alice','Bob',0,?"+absent).bind(new Date().toISOString()),
  ];
  await env.DB.batch(statements);
}
