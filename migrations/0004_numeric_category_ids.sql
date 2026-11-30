-- Rebuild parent and child tables together, retaining every entry snapshot.
PRAGMA defer_foreign_keys=ON;
CREATE TABLE category_id_map(old_id TEXT PRIMARY KEY,new_id INTEGER NOT NULL UNIQUE);
INSERT INTO category_id_map SELECT id,ROW_NUMBER() OVER (ORDER BY rowid) FROM categories;
CREATE TABLE categories_new (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 name TEXT NOT NULL,
 shares_a INTEGER NOT NULL CHECK(shares_a>=0),
 shares_b INTEGER NOT NULL CHECK(shares_b>=0),
 active INTEGER NOT NULL DEFAULT 1,
 name_mode TEXT NOT NULL DEFAULT 'custom' CHECK(name_mode IN ('custom','participant_a_full','participant_b_full')),
 CHECK(shares_a+shares_b>0)
);
INSERT INTO categories_new(id,name,shares_a,shares_b,active,name_mode)
SELECT m.new_id,c.name,c.shares_a,c.shares_b,c.active,
 CASE WHEN c.id='all-a' AND c.name IN ('小 A 全出','Alice 全出') THEN 'participant_a_full'
 WHEN c.id='all-b' AND c.name IN ('小 B 全出','Bob 全出') THEN 'participant_b_full'
 ELSE 'custom' END
FROM categories c JOIN category_id_map m ON c.id=m.old_id ORDER BY m.new_id;
CREATE TABLE entries_new (
 id TEXT PRIMARY KEY, request_id TEXT NOT NULL UNIQUE, payer TEXT NOT NULL CHECK(payer IN ('A','B')),
 amount TEXT NOT NULL, currency TEXT NOT NULL, rate TEXT NOT NULL,
 category_id INTEGER NOT NULL REFERENCES categories_new(id), category_name TEXT NOT NULL,
 shares_a INTEGER NOT NULL, shares_b INTEGER NOT NULL,
 total_cents INTEGER NOT NULL, a_cents INTEGER NOT NULL, b_cents INTEGER NOT NULL, impact_cents INTEGER NOT NULL,
 memo TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 CHECK(a_cents+b_cents=total_cents)
);
INSERT INTO entries_new(id,request_id,payer,amount,currency,rate,category_id,category_name,shares_a,shares_b,total_cents,a_cents,b_cents,impact_cents,memo,created_at,updated_at,deleted_at,version) SELECT e.id,e.request_id,e.payer,e.amount,e.currency,e.rate,m.new_id,e.category_name,e.shares_a,e.shares_b,e.total_cents,e.a_cents,e.b_cents,e.impact_cents,e.memo,e.created_at,e.updated_at,e.deleted_at,e.version FROM entries e JOIN category_id_map m ON e.category_id=m.old_id;
DROP TABLE entries;
DROP TABLE categories;
ALTER TABLE categories_new RENAME TO categories;
ALTER TABLE entries_new RENAME TO entries;
CREATE INDEX entries_created ON entries(created_at DESC);
DROP TABLE category_id_map;
