-- Independent of the journal. A single shared limit also covers rotating IPs.
CREATE TABLE IF NOT EXISTS unlock_limit (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  attempts INTEGER NOT NULL,
  started INTEGER NOT NULL
) STRICT;
