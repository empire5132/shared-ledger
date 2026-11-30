CREATE TABLE settings (id INTEGER PRIMARY KEY CHECK(id=1), name_a TEXT NOT NULL, name_b TEXT NOT NULL, opening_cents INTEGER NOT NULL DEFAULT 0, opening_at TEXT NOT NULL);
INSERT INTO settings VALUES(1,'小 A','小 B',0,strftime('%Y-%m-%dT%H:%M:%fZ','now'));
CREATE TABLE categories (id TEXT PRIMARY KEY, name TEXT NOT NULL, shares_a INTEGER NOT NULL CHECK(shares_a>=0), shares_b INTEGER NOT NULL CHECK(shares_b>=0), active INTEGER NOT NULL DEFAULT 1, CHECK(shares_a+shares_b>0));
INSERT INTO categories VALUES('food','餐飲',1,1,1),('home','日用品',1,1,1),('rent','房租',1,2,1),('all-a','小 A 全出',1,0,1),('all-b','小 B 全出',0,1,1);
CREATE TABLE currencies(code TEXT PRIMARY KEY, name TEXT NOT NULL, rate TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1);
INSERT INTO currencies VALUES('TWD','新台幣','1',1),('JPY','日圓','0.22',1),('USD','美元','32',1);
CREATE TABLE entries (
 id TEXT PRIMARY KEY, request_id TEXT NOT NULL UNIQUE, payer TEXT NOT NULL CHECK(payer IN ('A','B')),
 amount TEXT NOT NULL, currency TEXT NOT NULL, rate TEXT NOT NULL,
 category_id TEXT NOT NULL REFERENCES categories(id), category_name TEXT NOT NULL,
 shares_a INTEGER NOT NULL, shares_b INTEGER NOT NULL,
 total_cents INTEGER NOT NULL, a_cents INTEGER NOT NULL, b_cents INTEGER NOT NULL, impact_cents INTEGER NOT NULL,
 memo TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
 CHECK(a_cents+b_cents=total_cents)
);
CREATE INDEX entries_created ON entries(created_at DESC);
CREATE TABLE sessions(token_hash TEXT PRIMARY KEY, expires_at INTEGER NOT NULL, password_version TEXT NOT NULL);
CREATE TABLE attempts(key TEXT PRIMARY KEY, failures INTEGER NOT NULL, window_at INTEGER NOT NULL);
