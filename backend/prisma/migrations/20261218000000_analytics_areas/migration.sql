-- Analytics: named areas (compounds, townships) and the area of each case.

CREATE TABLE "Area" (
  "id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "district" TEXT,
  "province" "Province",
  "center_lat" DOUBLE PRECISION NOT NULL,
  "center_lng" DOUBLE PRECISION NOT NULL,
  "radius_km" DOUBLE PRECISION NOT NULL DEFAULT 2,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "created_date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_date" TIMESTAMP(3) NOT NULL,
  "created_by" TEXT,
  CONSTRAINT "Area_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "Area_name_district_key" ON "Area"("name", "district");

ALTER TABLE "Case" ADD COLUMN "area_id" TEXT;
ALTER TABLE "Case" ADD CONSTRAINT "Case_area_id_fkey" FOREIGN KEY ("area_id") REFERENCES "Area"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "Case_created_date_idx" ON "Case"("created_date");

-- Database rules, like the other tables: staff may read the list of areas; only the server
-- (system) writes it, after checking that the caller is a super admin.
ALTER TABLE "Area" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Area" FORCE ROW LEVEL SECURITY;
CREATE POLICY beka_read ON "Area" FOR SELECT
  USING (beka_is_system() OR beka_role() IN ('responder', 'admin', 'super_admin'));
CREATE POLICY beka_write ON "Area" FOR ALL
  USING (beka_is_system())
  WITH CHECK (beka_is_system());
