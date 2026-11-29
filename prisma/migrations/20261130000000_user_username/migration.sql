-- Public usernames (contract 1.4). Additive: existing users keep NULL until they choose one.
ALTER TABLE "users" ADD COLUMN "username" TEXT,
ADD COLUMN "usernameKey" TEXT;

-- Case-insensitive uniqueness: usernameKey is lower(username), written by the server.
CREATE UNIQUE INDEX "users_usernameKey_key" ON "users"("usernameKey");
