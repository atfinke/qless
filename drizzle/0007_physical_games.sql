-- A physical import represents a single confirmed layout. Keep it separate
-- from Solo and Together even if another writer reuses its game ID.
CREATE TRIGGER protect_physical_game BEFORE INSERT ON qsolutions
WHEN EXISTS (
  SELECT 1 FROM qsolutions s
  WHERE s.device=NEW.device AND s.game_id=NEW.game_id
    AND (json_extract(NEW.detail,'$.mode')='physical'
      OR json_extract(s.detail,'$.mode')='physical')
)
BEGIN
  SELECT RAISE(IGNORE);
END;
