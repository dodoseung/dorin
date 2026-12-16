-- Seed exactly once from a verified encrypted export. Never seed on read.
CREATE TABLE IF NOT EXISTS book (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  revision INTEGER NOT NULL CHECK (revision >= 0 AND revision <= 9007199254740991),
  payload TEXT NOT NULL CHECK (length(payload) BETWEEN 64 AND 1500000)
) STRICT;
