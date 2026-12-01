-- Apply to the Vibe OS Postgres database before deploying this change.
BEGIN;
SET LOCAL lock_timeout = '5s';
ALTER TABLE "public"."User"
  ADD COLUMN IF NOT EXISTS "passwordResetTokenHash" TEXT,
  ADD COLUMN IF NOT EXISTS "passwordResetExpires" TIMESTAMP(3);
CREATE UNIQUE INDEX IF NOT EXISTS "User_passwordResetTokenHash_key"
  ON "public"."User" ("passwordResetTokenHash");
COMMIT;
