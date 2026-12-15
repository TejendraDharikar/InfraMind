-- Every session token carries the user's sessionVersion; a password change
-- bumps it, which ends the sessions signed before. Existing tokens carry no
-- version and count as 0, so nobody is signed out by this migration.
ALTER TABLE "User" ADD COLUMN "sessionVersion" INTEGER NOT NULL DEFAULT 0;
