-- Accountability for emergency alerts: who was alerted, who saw it, who claimed it, who missed it and why.
ALTER TABLE "Case"
  ADD COLUMN "unclaimed_since" TIMESTAMP(3),
  ADD COLUMN "escalation_level" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "claim_round" INTEGER NOT NULL DEFAULT 0;

CREATE TABLE "AlertRecipient" (
  "id" TEXT NOT NULL,
  "case_id" TEXT NOT NULL,
  "claim_round" INTEGER NOT NULL DEFAULT 0,
  "staff_id" TEXT NOT NULL,
  "staff_email" TEXT NOT NULL,
  "level" INTEGER NOT NULL DEFAULT 0,
  "on_duty" BOOLEAN NOT NULL,
  "alerted_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "seen_at" TIMESTAMP(3),
  "outcome" TEXT,
  "decided_at" TIMESTAMP(3),
  "reason_code" TEXT,
  "reason_note" TEXT,
  "reason_at" TIMESTAMP(3),
  "created_date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AlertRecipient_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "AlertRecipient_case_id_claim_round_staff_id_key" ON "AlertRecipient"("case_id", "claim_round", "staff_id");
CREATE INDEX "AlertRecipient_staff_id_outcome_idx" ON "AlertRecipient"("staff_id", "outcome");
CREATE INDEX "AlertRecipient_case_id_idx" ON "AlertRecipient"("case_id");

-- Database rules, like the other tables: the server (system) writes these records; a staff
-- member can read their own; administrators read them through the server after its checks.
ALTER TABLE "AlertRecipient" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "AlertRecipient" FORCE ROW LEVEL SECURITY;
CREATE POLICY beka_read ON "AlertRecipient" FOR SELECT
  USING (beka_is_system() OR beka_role() = 'super_admin' OR staff_email = beka_email());
CREATE POLICY beka_write ON "AlertRecipient" FOR ALL
  USING (beka_is_system())
  WITH CHECK (beka_is_system());
