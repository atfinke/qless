CREATE TABLE qrooms (code TEXT PRIMARY KEY, expires INTEGER NOT NULL, v INTEGER NOT NULL, round INTEGER NOT NULL, board TEXT NOT NULL, locks TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE qplayers (token TEXT PRIMARY KEY, room TEXT NOT NULL REFERENCES qrooms(code) ON DELETE CASCADE, id TEXT NOT NULL, name TEXT NOT NULL, seen INTEGER NOT NULL, cursor TEXT);
--> statement-breakpoint
CREATE INDEX qplayers_room_seen ON qplayers(room,seen);
