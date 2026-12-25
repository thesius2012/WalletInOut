CREATE TABLE boxes (box TEXT PRIMARY KEY, made INTEGER NOT NULL);
-- AUTOINCREMENT: a number is never used again, so the app can tell what it has already taken.
CREATE TABLE items (id INTEGER PRIMARY KEY AUTOINCREMENT, box TEXT NOT NULL, amount INTEGER NOT NULL, place TEXT NOT NULL, at INTEGER NOT NULL);
CREATE INDEX items_box ON items (box);
