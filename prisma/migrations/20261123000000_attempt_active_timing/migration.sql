-- Server-measured active play time. Existing attempts keep WALL timing, so web
-- and already-installed native clients behave exactly as before.
CREATE TYPE "AttemptTimingMode" AS ENUM ('WALL', 'ACTIVE');

ALTER TABLE "puzzle_attempts"
  ADD COLUMN "timingMode" "AttemptTimingMode" NOT NULL DEFAULT 'WALL',
  ADD COLUMN "activeSince" TIMESTAMP(3);

-- A running active segment exists only for ACTIVE timing.
ALTER TABLE "puzzle_attempts"
  ADD CONSTRAINT "puzzle_attempts_active_since_timing_check"
  CHECK ("activeSince" IS NULL OR "timingMode" = 'ACTIVE');
