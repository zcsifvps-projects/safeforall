-- Role-based access control: a super admin role, departments, and atomic case numbers.

-- New values. (They are not used inside this migration, so they are safe to add here.)
ALTER TYPE "Role" ADD VALUE IF NOT EXISTS 'super_admin';
ALTER TYPE "CaseUpdateType" ADD VALUE IF NOT EXISTS 'transfer';
ALTER TYPE "IncidentType" ADD VALUE IF NOT EXISTS 'online_abuse';
ALTER TYPE "IncidentType" ADD VALUE IF NOT EXISTS 'child_abuse';

-- Departments
CREATE TABLE "Department" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "handles" TEXT[],
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_date" TIMESTAMP(3) NOT NULL,
    "created_by" TEXT,
    CONSTRAINT "Department_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "Department_code_key" ON "Department"("code");

ALTER TABLE "User" ADD COLUMN "department_id" TEXT;
ALTER TABLE "Case" ADD COLUMN "department_id" TEXT;
CREATE INDEX "User_department_id_idx" ON "User"("department_id");
CREATE INDEX "Case_department_id_idx" ON "Case"("department_id");
ALTER TABLE "User" ADD CONSTRAINT "User_department_id_fkey" FOREIGN KEY ("department_id") REFERENCES "Department"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Case" ADD CONSTRAINT "Case_department_id_fkey" FOREIGN KEY ("department_id") REFERENCES "Department"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- One counter per year for GBV-YYYY-NNNN, started from the highest number already used.
CREATE TABLE "CaseCounter" (
    "year" INTEGER NOT NULL,
    "n" INTEGER NOT NULL,
    CONSTRAINT "CaseCounter_pkey" PRIMARY KEY ("year")
);
INSERT INTO "CaseCounter" ("year", "n")
SELECT split_part("case_id", '-', 2)::int, MAX(split_part("case_id", '-', 3)::int)
FROM "Case" WHERE "case_id" ~ '^GBV-[0-9]{4}-[0-9]+$'
GROUP BY 1
ON CONFLICT ("year") DO NOTHING;
