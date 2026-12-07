-- Offline friend-invite notifications (iOS push, src/push.js). Only adds tables.
-- push_tokens: the APNs device tokens of a player (hex), at most 5 per player (the oldest go). A token belongs to ONE player: when it is registered by another
-- player (a phone that changed hands, a new account) it simply changes owner. lang = zh | en | ja (the language of the text), env = prod | dev (which APNs host).
CREATE TABLE push_tokens (
  token TEXT PRIMARY KEY,
  pid INTEGER NOT NULL,
  lang TEXT NOT NULL,
  env TEXT NOT NULL,
  ts INTEGER NOT NULL
);
CREATE INDEX push_tokens_pid ON push_tokens (pid);
-- push_log: every notification sent (frm invited "to"), the limits are counted from it (per pair, per sender per day, per receiver per hour). Kept 7 days.
CREATE TABLE push_log (
  frm INTEGER NOT NULL,
  "to" INTEGER NOT NULL,
  ts INTEGER NOT NULL
);
CREATE INDEX push_log_pair ON push_log (frm, "to", ts);
CREATE INDEX push_log_frm ON push_log (frm, ts);
CREATE INDEX push_log_to ON push_log ("to", ts);
