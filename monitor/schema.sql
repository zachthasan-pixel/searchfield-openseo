-- Everything lives in one row, so a page view reads one row and a check round
-- is saved in one atomic step. `slot` is the newest timer slot that has started.
CREATE TABLE IF NOT EXISTS monitor (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  slot INTEGER NOT NULL,
  json TEXT NOT NULL
);
