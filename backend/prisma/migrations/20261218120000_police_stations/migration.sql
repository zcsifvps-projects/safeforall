-- Police stations, the station each staff member works at, and the station an emergency was sent
-- to first.

CREATE TABLE "PoliceStation" (
  "id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "google_place_id" TEXT,
  "lat" DOUBLE PRECISION NOT NULL,
  "lng" DOUBLE PRECISION NOT NULL,
  "address" TEXT,
  "phone" TEXT,
  "district" TEXT,
  "province" "Province",
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "source" TEXT NOT NULL DEFAULT 'manual',
  "google_refreshed_at" TIMESTAMP(3),
  "created_date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_date" TIMESTAMP(3) NOT NULL,
  "created_by" TEXT,
  CONSTRAINT "PoliceStation_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "PoliceStation_google_place_id_key" ON "PoliceStation"("google_place_id");

ALTER TABLE "User" ADD COLUMN "station_id" TEXT;
ALTER TABLE "User" ADD CONSTRAINT "User_station_id_fkey" FOREIGN KEY ("station_id") REFERENCES "PoliceStation"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "User_station_id_idx" ON "User"("station_id");

ALTER TABLE "Case" ADD COLUMN "station_id" TEXT;
ALTER TABLE "Case" ADD COLUMN "station_distance_km" DOUBLE PRECISION;
ALTER TABLE "Case" ADD CONSTRAINT "Case_station_id_fkey" FOREIGN KEY ("station_id") REFERENCES "PoliceStation"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Database rules, like the other tables: staff may read the list; only the server (system) writes
-- it, after checking the caller. Survivors get nearby stations through the server.
ALTER TABLE "PoliceStation" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "PoliceStation" FORCE ROW LEVEL SECURITY;
CREATE POLICY beka_read ON "PoliceStation" FOR SELECT
  USING (beka_is_system() OR beka_role() IN ('responder', 'admin', 'super_admin'));
CREATE POLICY beka_write ON "PoliceStation" FOR ALL
  USING (beka_is_system())
  WITH CHECK (beka_is_system());
