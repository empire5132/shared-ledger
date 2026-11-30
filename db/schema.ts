import { sql } from 'drizzle-orm';
import { sqliteTable, integer, text, check, index } from 'drizzle-orm/sqlite-core';
export const settings = sqliteTable('settings', {
  id: integer('id').primaryKey(), name_a: text('name_a').notNull(), name_b: text('name_b').notNull(),
  opening_cents: integer('opening_cents').notNull().default(0), opening_at: text('opening_at').notNull(),
}, t => [check('single_settings', sql`${t.id}=1`)]);
export const categories = sqliteTable('categories', {
  id: integer('id').primaryKey({autoIncrement:true}), name: text('name').notNull(),
  shares_a: integer('shares_a').notNull(), shares_b: integer('shares_b').notNull(),
  active: integer('active').notNull().default(1), name_mode: text('name_mode').notNull().default('custom'),
}, t => [check('shares_a_nonnegative',sql`${t.shares_a}>=0`),check('shares_b_nonnegative',sql`${t.shares_b}>=0`),check('positive_total_shares',sql`${t.shares_a}+${t.shares_b}>0`),check('category_name_mode',sql`${t.name_mode} IN ('custom','participant_a_full','participant_b_full')`)]);
export const currencies = sqliteTable('currencies', {
  code: text('code').primaryKey(), name: text('name').notNull(), rate: text('rate').notNull(),
  active: integer('active').notNull().default(1), rate_source: text('rate_source'), rate_date: text('rate_date'), rate_fetched_at: text('rate_fetched_at'),
});
export const entries = sqliteTable('entries', {
  id:text('id').primaryKey(), request_id:text('request_id').notNull().unique(), payer:text('payer').notNull(),
  amount:text('amount').notNull(), currency:text('currency').notNull(), rate:text('rate').notNull(),
  category_id:integer('category_id').notNull().references(()=>categories.id), category_name:text('category_name').notNull(),
  shares_a:integer('shares_a').notNull(), shares_b:integer('shares_b').notNull(), total_cents:integer('total_cents').notNull(),
  a_cents:integer('a_cents').notNull(), b_cents:integer('b_cents').notNull(), impact_cents:integer('impact_cents').notNull(),
  memo:text('memo').notNull(),created_at:text('created_at').notNull(),updated_at:text('updated_at').notNull(),deleted_at:text('deleted_at'),version:integer('version').notNull().default(1),
},t=>[check('valid_payer',sql`${t.payer} IN ('A','B')`),check('conserved_amount',sql`${t.a_cents}+${t.b_cents}=${t.total_cents}`),index('entries_created').on(t.created_at)]);
export const sessions=sqliteTable('sessions',{token_hash:text('token_hash').primaryKey(),expires_at:integer('expires_at').notNull(),password_version:text('password_version').notNull()});
export const attempts=sqliteTable('attempts',{key:text('key').primaryKey(),failures:integer('failures').notNull(),window_at:integer('window_at').notNull()});
