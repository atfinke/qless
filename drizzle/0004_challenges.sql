-- A challenge outlives both the originating game and any live room.
CREATE TABLE qchallenges (
  code TEXT PRIMARY KEY,
  owner TEXT NOT NULL,
  name TEXT NOT NULL,
  detail TEXT NOT NULL
);
--> statement-breakpoint
CREATE TABLE qattempts (
  code TEXT NOT NULL REFERENCES qchallenges(code) ON DELETE CASCADE,
  device TEXT NOT NULL,
  name TEXT NOT NULL,
  started_at INTEGER NOT NULL,
  detail TEXT,
  PRIMARY KEY (code, device)
);
