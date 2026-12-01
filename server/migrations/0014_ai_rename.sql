-- v67: AI opponents (src/ai.js, src/aiapi.js, src/arena.js), the AI board, real plays today, and the rename card. Only adds columns and tables.
--
-- players.nfree: end of the free rename period (ms). A new player gets created + 7 days (lb.js /lb/name); a player who already has a nickname when this migration runs gets
--   7 days from now (the migration runs at deploy time). NULL (a player made between this migration and the new Worker): the Worker starts the 7 days when it first sees the row.
-- players.rncard: rename cards held (src/iap.js: the consumable com.nocticat.pingponglight.rename adds 1, a refund takes it back, never below 0).
-- iaptx.qty: how many units a rename-card transaction gave (a refund takes the same number back). Other products leave it at 1.
ALTER TABLE players ADD COLUMN nfree INTEGER;
ALTER TABLE players ADD COLUMN rncard INTEGER NOT NULL DEFAULT 0;
UPDATE players SET nfree = (CAST(strftime('%s', 'now') AS INTEGER) + 7 * 86400) * 1000;
ALTER TABLE iaptx ADD COLUMN qty INTEGER NOT NULL DEFAULT 1;

-- players.hfix: when a hidden nickname was last fixed for free (lb.js /lb/name): at most once in 30 days, so a nickname cannot be "fixed" again and again at no cost.
-- reports.done: 1 = the reports of a nickname that was fixed for free: they stay (the same network cannot report that player again and count again) but no longer count towards hiding.
ALTER TABLE players ADD COLUMN hfix INTEGER NOT NULL DEFAULT 0;
ALTER TABLE reports ADD COLUMN done INTEGER NOT NULL DEFAULT 0;

-- daystat: real plays per Taiwan day (a finished single-player clear, or a counted duel round / a round of one player with AI). AI plays are never counted here.
CREATE TABLE daystat (
  day INTEGER PRIMARY KEY,
  plays INTEGER NOT NULL DEFAULT 0
);

-- aistate: what real players have changed about an AI (only AIs that met a player have a row; everything else is computed from the aid, src/ai.js).
--   adj: rating shift in log-rank units (positive = worse), clamped by the Worker; w / l: matches the AI won / lost against real players; peak: best rank seen (0 = none yet);
--   rec: JSON, the last 10 matches against real players [{vs, win, di, song, day, ts}]; ts: last change.
CREATE TABLE aistate (
  aid INTEGER NOT NULL, di INTEGER NOT NULL,
  adj REAL NOT NULL DEFAULT 0,
  w INTEGER NOT NULL DEFAULT 0, l INTEGER NOT NULL DEFAULT 0,
  peak INTEGER NOT NULL DEFAULT 0,
  rec TEXT NOT NULL DEFAULT '[]',
  ts INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (aid, di)
);

-- aivs: one row per (real player, AI): matches won / lost by the player, and when they last met. Goes with the player's account (lb.js wipe).
CREATE TABLE aivs (
  pid INTEGER NOT NULL, aid INTEGER NOT NULL,
  w INTEGER NOT NULL DEFAULT 0, l INTEGER NOT NULL DEFAULT 0,
  ts INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (pid, aid)
);
CREATE INDEX aivs_aid ON aivs (aid);

-- aitop: the top 100 AIs of each difficulty for one Taiwan day (written by the hourly job once a day, or by the first /ai/top of the day).
CREATE TABLE aitop (
  di INTEGER NOT NULL, rank INTEGER NOT NULL,
  aid INTEGER NOT NULL, rating INTEGER NOT NULL, day INTEGER NOT NULL,
  PRIMARY KEY (di, rank)
);
