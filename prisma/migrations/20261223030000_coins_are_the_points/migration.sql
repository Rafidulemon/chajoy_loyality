-- Coins are the points: the coin ledger alone buys the game reward and ranks the weekly leaderboard, so the separate points
-- records from earlier the same day go again. No reward was ever bought with them.
DROP TABLE "PointClaim";

DROP INDEX "GameRun_finishedAt_idx";
ALTER TABLE "GameRun" DROP CONSTRAINT "GameRun_score_nonneg";
ALTER TABLE "GameRun" DROP COLUMN "score";
