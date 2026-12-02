-- Security + mobile app support
ALTER TABLE "User" ADD COLUMN "token_version" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "User" ADD COLUMN "deleted_at" TIMESTAMP(3);

ALTER TABLE "AccessCode" ADD COLUMN "uses" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "AccessCode" ADD COLUMN "max_uses" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "AccessCode" ADD COLUMN "expires_at" TIMESTAMP(3);

-- Known default codes from the old seed must never work again.
UPDATE "AccessCode" SET "is_active" = false WHERE "code" IN ('ADMIN-2024','RESPONDER-2024');
-- Access codes can no longer grant admin.
UPDATE "AccessCode" SET "is_active" = false WHERE "role" = 'admin';

CREATE TABLE "DeviceToken" (
    "id" TEXT NOT NULL,
    "user_email" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "platform" TEXT,
    "created_date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_date" TIMESTAMP(3) NOT NULL,
    "created_by" TEXT,
    CONSTRAINT "DeviceToken_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "DeviceToken_token_key" ON "DeviceToken"("token");
CREATE INDEX "DeviceToken_user_email_idx" ON "DeviceToken"("user_email");

-- Old forged/unused reset or verification codes: clear them out.
DELETE FROM "TwoFactorCode";
DELETE FROM "OtpVerification";

ALTER TABLE "User" ADD COLUMN "suspended" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "User" ADD COLUMN "consent_version" TEXT;
ALTER TABLE "User" ADD COLUMN "consent_at" TIMESTAMP(3);
