-- Username change cooldown (7 days between replacing an existing username). Additive and nullable:
-- NULL means the current name was never replaced, so the next change is allowed.
ALTER TABLE "users" ADD COLUMN "usernameChangedAt" TIMESTAMP(3);
