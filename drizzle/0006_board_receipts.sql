-- A random identifier per attempt lets a viewer acknowledge one specific
-- solution without revealing anyone's device key or linking different games.
ALTER TABLE qattempts ADD COLUMN board_id TEXT;
--> statement-breakpoint
UPDATE qattempts SET board_id=lower(hex(randomblob(16)));
--> statement-breakpoint
CREATE UNIQUE INDEX qattempts_board ON qattempts(code,board_id);
--> statement-breakpoint
CREATE TABLE qchallenge_reads (
  device TEXT NOT NULL,
  code TEXT NOT NULL REFERENCES qchallenges(code) ON DELETE CASCADE,
  board_id TEXT NOT NULL,
  PRIMARY KEY (device,code,board_id)
);
--> statement-breakpoint
-- Old comparisons counted the viewer first, then the host (if different),
-- followed by the other submissions in solve order.
WITH boards AS (
  SELECT code,owner AS player,'host' AS board_id,0 AS solved_at,0 AS seq FROM qchallenges
  UNION ALL
  SELECT code,device,board_id,json_extract(detail,'$.solvedAt'),rowid
  FROM qattempts WHERE detail IS NOT NULL
), viewed AS (
  SELECT v.device,v.code,b.board_id,v.seen_count,
    ROW_NUMBER() OVER (PARTITION BY v.device,v.code ORDER BY b.solved_at,b.seq) AS position
  FROM qchallenge_views v JOIN boards b ON b.code=v.code AND b.player<>v.device
  WHERE v.seen_count>1
)
INSERT INTO qchallenge_reads(device,code,board_id)
SELECT device,code,board_id FROM viewed WHERE position<seen_count;
