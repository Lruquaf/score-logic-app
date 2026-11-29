-- Stars for solved attempts (rule stars-v1, lib/puzzles/stars.ts) and the best stars per player and puzzle.
ALTER TABLE "puzzle_attempts" ADD COLUMN "stars" INTEGER;
ALTER TABLE "puzzle_attempts"
  ADD CONSTRAINT "puzzle_attempts_stars_check"
  CHECK ("stars" IS NULL OR ("stars" BETWEEN 1 AND 3 AND "status" = 'SOLVED'));

ALTER TABLE "user_puzzle_progress" ADD COLUMN "bestStars" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "user_puzzle_progress"
  ADD CONSTRAINT "user_puzzle_progress_best_stars_check"
  CHECK ("bestStars" BETWEEN 0 AND 3);

-- Backfill. Same rule as starsFor(): par = 90 + effectiveDifficultyScore * 6 seconds;
-- 3 = no hints and time <= par, 2 = at most 2 hints and time <= 2 * par, otherwise 1.
-- backfill:start
UPDATE "puzzle_attempts" AS a
SET "stars" = CASE
  WHEN a."hintsUsed" = 0 AND a."elapsedTimeSec" <= 90 + p."effectiveDifficultyScore" * 6 THEN 3
  WHEN a."hintsUsed" <= 2 AND a."elapsedTimeSec" <= 2 * (90 + p."effectiveDifficultyScore" * 6) THEN 2
  ELSE 1
END
FROM "puzzles" AS p
WHERE p."id" = a."puzzleId" AND a."status" = 'SOLVED' AND a."stars" IS NULL;

UPDATE "user_puzzle_progress" AS u
SET "bestStars" = best."stars"
FROM (
  SELECT "userId", "puzzleId", MAX("stars") AS "stars"
  FROM "puzzle_attempts"
  WHERE "stars" IS NOT NULL
  GROUP BY "userId", "puzzleId"
) AS best
WHERE best."userId" = u."userId" AND best."puzzleId" = u."puzzleId" AND best."stars" > u."bestStars";
-- backfill:end
