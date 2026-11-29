-- Yawmi v2.0: Overtime Request Governance
-- Allow 'overtime' as a valid request type in public.requests so overtime
-- can only be credited through explicit approved employee requests.

DO $$
DECLARE
  v_constraint_name TEXT;
BEGIN
  SELECT conname INTO v_constraint_name
  FROM pg_constraint
  WHERE conrelid = 'public.requests'::regclass
    AND contype = 'c'
    AND pg_get_constraintdef(oid) LIKE '%type%';

  IF v_constraint_name IS NOT NULL THEN
    EXECUTE format('ALTER TABLE public.requests DROP CONSTRAINT %I', v_constraint_name);
  END IF;

  ALTER TABLE public.requests
    ADD CONSTRAINT requests_type_check
    CHECK (type IN ('manual_edit', 'leave', 'permission', 'shift_change', 'device_reset', 'salary_confirmation', 'overtime'));
END $$;
