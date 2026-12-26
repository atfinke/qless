-- Opening an invitation saves it without creating a timed attempt.
CREATE TABLE qchallenge_views (
  device TEXT NOT NULL,
  code TEXT NOT NULL REFERENCES qchallenges(code) ON DELETE CASCADE,
  seen_count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (device, code)
);
--> statement-breakpoint
CREATE INDEX qchallenges_owner ON qchallenges(owner, code);
--> statement-breakpoint
CREATE INDEX qattempts_device ON qattempts(device, code);
--> statement-breakpoint
ALTER TABLE qattempts ADD COLUMN show_time INTEGER NOT NULL DEFAULT 1;
