import { spawnSync } from 'node:child_process';
import { readFileSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { unstable_readConfig as readConfig } from 'wrangler';

const wrangler = fileURLToPath(new URL('../node_modules/wrangler/bin/wrangler.js', import.meta.url));
const extra = process.argv.slice(2);
if (extra.length && (extra.length !== 2 || extra[0] !== '--persist-to' || !extra[1]))
  throw Error('Usage: node scripts/migrate-local.mjs [--persist-to directory]');
const state = resolve(extra[1] || '.wrangler/state');
const environment = {...process.env,
  WRANGLER_LOG_PATH: process.env.WRANGLER_LOG_PATH || resolve('.wrangler/logs'),
  XDG_CONFIG_HOME: process.env.XDG_CONFIG_HOME || resolve('.wrangler/config'),
};
function execute(args, config='wrangler.jsonc', capture=false) {
  const result = spawnSync(process.execPath, [wrangler, 'd1', ...args, 'DB', '--local', '--config', config, '--persist-to', state], {
    encoding:'utf8', stdio:capture ? ['ignore','pipe','pipe'] : 'inherit', env:environment,
  });
  if (result.error || result.status !== 0) throw Error('Local migration failed. Existing data was not reset.');
  return result.stdout;
}
function query(sql) {
  const result = JSON.parse(execute(['execute','--command',sql,'--json'], 'wrangler.jsonc', true));
  if (!Array.isArray(result[0]?.results)) throw Error('Unexpected database inspection response.');
  return result[0].results;
}
const tables = query("SELECT name FROM sqlite_master WHERE type='table'").map(row=>row.name);
const names = tables.includes('d1_migrations') ? query('SELECT name FROM d1_migrations').map(row=>row.name) : [];
const journal = JSON.parse(readFileSync('drizzle/meta/_journal.json','utf8'));
const baseline = journal.entries[0].tag + '.sql';
if (!names.includes(baseline) && names.includes('0001_initial.sql')) {
  // Upgrade existing legacy ledgers, then mark the equivalent canonical baseline
  // as applied. Never replay CREATE TABLE over existing application tables.
  const config = readConfig({config:'wrangler.jsonc'}, {hideWarnings:true});
  const binding = config.d1_databases.find(db=>db.binding === 'DB');
  if (!binding) throw Error('Missing local DB binding.');
  mkdirSync('.wrangler', {recursive:true});
  const legacyConfig = resolve('.wrangler/legacy-migrations.json');
  writeFileSync(legacyConfig, JSON.stringify({name:config.name,compatibility_date:config.compatibility_date,
    d1_databases:[{...binding,migrations_dir:resolve('migrations')}]}));
  try { execute(['migrations','apply'], legacyConfig); }
  finally { rmSync(legacyConfig, {force:true}); }
  const snapshot = JSON.parse(readFileSync('drizzle/meta/0000_snapshot.json','utf8'));
  for (const table of Object.values(snapshot.tables)) {
    const actual = query(`PRAGMA table_info('${table.name}')`);
    const expected = Object.values(table.columns);
    if (actual.length !== expected.length || expected.some(column => !actual.some(a=>
      a.name===column.name && a.type.toLowerCase()===column.type.toLowerCase() &&
      (column.primaryKey || Boolean(a.notnull)===column.notNull))))
      throw Error('Legacy schema does not match the canonical baseline. No baseline was recorded.');
  }
  if (query('PRAGMA foreign_key_check').length) throw Error('Foreign key validation failed.');
  execute(['execute','--command',`INSERT INTO d1_migrations(name) VALUES('${baseline.replaceAll("'","''")}')`]);
} else if (tables.includes('settings') && !names.includes(baseline)) {
  throw Error('Unrecognized local migration history. Preserve this database and inspect it before migrating.');
}
execute(['migrations','apply']);
