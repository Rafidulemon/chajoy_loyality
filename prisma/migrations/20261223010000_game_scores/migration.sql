-- Points per run, for Penguin Run's weekly leaderboard. Runs from before this have none.
ALTER TABLE "GameRun" ADD COLUMN "score" INTEGER NOT NULL DEFAULT 0;

-- The leaderboard reads the runs that ended this week.
CREATE INDEX "GameRun_finishedAt_idx" ON "GameRun"("finishedAt" DESC);

-- Rules Prisma cannot express ---------------------------------------------------------------------------------------

ALTER TABLE "GameRun" ADD CONSTRAINT "GameRun_score_nonneg" CHECK ("score" >= 0);
