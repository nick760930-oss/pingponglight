-- v70: where new web players come from. A link such as pingponglight.vercel.app/?src=tiktok makes the page send its source once per device (src/visits.js).
-- Only counters per Taiwan day and source are kept: no player id, key, key hash or network address.
--   nv: devices that arrived with this source and had never played on that browser; bk: devices that had played before (a returning player);
--   pl: of the new devices (nv), how many then finished or failed their first round (the tutorial and duels count; counted on the day it was played).
-- At most 40 sources per day; any further new source is counted as 'other'. Rows older than 400 days are deleted by the hourly job.
CREATE TABLE srcstat (
  day INTEGER NOT NULL,
  src TEXT NOT NULL,
  nv INTEGER NOT NULL DEFAULT 0,
  bk INTEGER NOT NULL DEFAULT 0,
  pl INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, src)
);
