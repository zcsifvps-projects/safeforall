-- Report types: "Sexual harassment" is new. "Economic abuse" is no longer offered to survivors,
-- but stays in the type so older cases that have it still load.
ALTER TYPE "IncidentType" ADD VALUE IF NOT EXISTS 'sexual_harassment' AFTER 'sexual_violence';

-- Sexual harassment goes to the Victim Support Unit (cases with no matching department go there anyway).
UPDATE "Department" SET "handles" = array_append("handles", 'sexual_harassment')
WHERE "code" = 'VSU' AND NOT ('sexual_harassment' = ANY("handles"));
