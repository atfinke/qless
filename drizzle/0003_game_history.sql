-- Older Workers insert qplayers positionally. Leave that schema untouched.
CREATE TABLE qplayer_devices (
  token TEXT PRIMARY KEY REFERENCES qplayers(token) ON DELETE CASCADE,
  device TEXT NOT NULL
);
--> statement-breakpoint
ALTER TABLE qrooms ADD COLUMN game_id TEXT;
--> statement-breakpoint
ALTER TABLE qrooms ADD COLUMN solution TEXT;
--> statement-breakpoint
-- Snapshots are private to each device and survive room expiry.
CREATE TABLE qsolutions (
  device TEXT NOT NULL,
  game_id TEXT NOT NULL,
  layout TEXT NOT NULL,
  letters TEXT NOT NULL,
  solved_at INTEGER NOT NULL,
  detail TEXT NOT NULL,
  participants TEXT,
  PRIMARY KEY (device, game_id, layout)
);
--> statement-breakpoint
-- Record every present participant in the same atomic write as the room win.
-- Polls, lost responses and competing moves cannot miss or duplicate a win.
CREATE TRIGGER capture_room_solution AFTER UPDATE OF solution ON qrooms
WHEN NEW.solution IS NOT NULL
BEGIN
  INSERT OR IGNORE INTO qsolutions (device, game_id, layout, letters, solved_at, detail, participants)
  SELECT d.device, NEW.game_id,
    json_extract(NEW.solution, '$.layout'), json_extract(NEW.solution, '$.letters'),
    json_extract(NEW.solution, '$.solvedAt'), NEW.solution,
    (SELECT json_group_array(name) FROM (
      SELECT name FROM qplayers WHERE room = NEW.code AND seen > json_extract(NEW.solution, '$.activeSince')
      ORDER BY id
    ))
  FROM qplayers AS p JOIN qplayer_devices AS d ON d.token = p.token
  WHERE p.room = NEW.code
    AND p.seen > json_extract(NEW.solution, '$.activeSince')
    AND NOT EXISTS (
      SELECT 1 FROM qsolutions WHERE device = d.device AND game_id = NEW.game_id
        AND letters <> json_extract(NEW.solution, '$.letters')
    );
END;
