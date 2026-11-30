-- Replace only original defaults; preserve user names, custom categories and entry snapshots.
UPDATE settings SET name_a='Alice' WHERE name_a='小 A';
UPDATE settings SET name_b='Bob' WHERE name_b='小 B';
UPDATE categories SET name='Alice 全出' WHERE id='all-a' AND name='小 A 全出';
UPDATE categories SET name='Bob 全出' WHERE id='all-b' AND name='小 B 全出';
