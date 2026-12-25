CREATE TABLE funds (fund TEXT PRIMARY KEY, made INTEGER NOT NULL, rev INTEGER NOT NULL DEFAULT 0);
-- One table for all: money in (gop), money out (chi), people (nguoi), name of the fund (ten). Nothing is removed, only marked gone.
CREATE TABLE entries (fund TEXT NOT NULL, id TEXT NOT NULL, kind TEXT NOT NULL, amount INTEGER NOT NULL, who TEXT NOT NULL, note TEXT NOT NULL,
  date TEXT NOT NULL, at INTEGER NOT NULL, gone INTEGER NOT NULL, rev INTEGER NOT NULL, PRIMARY KEY (fund, id)) WITHOUT ROWID;
CREATE INDEX entries_rev ON entries (fund, rev);
