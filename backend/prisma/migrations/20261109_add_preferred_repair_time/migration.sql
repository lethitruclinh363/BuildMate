-- Preferred repair time requested by the customer (survey / start window).
-- Additive: existing repair_requests keep NULL for both columns.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'PreferredTimeUnit') THEN
    CREATE TYPE "PreferredTimeUnit" AS ENUM ('HOUR', 'DAY');
  END IF;
END $$;

ALTER TABLE repair_requests
  ADD COLUMN IF NOT EXISTS preferred_time_unit "PreferredTimeUnit",
  ADD COLUMN IF NOT EXISTS preferred_time_value INTEGER;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_repair_requests_preferred_time'
  ) THEN
    ALTER TABLE repair_requests
      ADD CONSTRAINT chk_repair_requests_preferred_time
      CHECK (
        (preferred_time_unit IS NULL AND preferred_time_value IS NULL)
        OR (
          preferred_time_unit = 'HOUR'
          AND preferred_time_value IN (1, 2, 3, 4, 6, 8, 12, 18, 23)
        )
        OR (
          preferred_time_unit = 'DAY'
          AND preferred_time_value IN (1, 2, 3, 5, 7, 14, 30)
        )
      );
  END IF;
END $$;
