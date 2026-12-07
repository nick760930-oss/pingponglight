-- 1.1 security pass (docs: ppl-review 資安 S-01, S-03, S-13). Only adds columns, indexes and tables.
-- scores.lh: SHA-256 of the timing errors of the beat log kept in this row (src/lb.js logHash). A run whose errors repeat those of another player's best run is a copy
-- (the starshade API hands out beat logs): it is refused as a board result. NULL for rows written before this migration (admin op 'lhfill' fills them).
ALTER TABLE scores ADD COLUMN lh TEXT;
CREATE INDEX scores_lh ON scores (lh) WHERE lh IS NOT NULL;
-- susruns: runs that did not go on a board because they look machine-made (why: steady, tight, few, grid, cap, flat) or copy another player's log (dup).
-- Nothing is given for them (no board, no experience, no achievements). Kept 90 days (reportSweep) and removed with the player; an admin can accept one (op 'susok').
CREATE TABLE susruns (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  board TEXT NOT NULL,
  pid INTEGER NOT NULL,
  ts INTEGER NOT NULL,
  why TEXT NOT NULL,
  acc INTEGER NOT NULL,
  err INTEGER NOT NULL,
  score INTEGER NOT NULL,
  pf TEXT,
  log TEXT
);
CREATE INDEX susruns_ts ON susruns (ts);
CREATE INDEX susruns_pid ON susruns (pid);
-- adminlog: every changing operation of /lb/admin (who = the token, so only what was done, to whom and when). Kept 2 years (reportSweep).
CREATE TABLE adminlog (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ts INTEGER NOT NULL,
  op TEXT NOT NULL,
  target INTEGER,
  note TEXT
);
CREATE INDEX adminlog_ts ON adminlog (ts);
