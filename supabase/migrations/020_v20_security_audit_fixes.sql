-- Yawmi v2.0: Pre-Launch Security Audit & Permissions Hardening
-- Ensures service_role has explicit full privileges on all core & v2.0 tables
-- used by authenticated server API routes (HQ plans, Email OTP, Smart Push, Auth).

GRANT ALL ON TABLE public.platform_settings TO service_role;
GRANT ALL ON TABLE public.companies TO service_role;
GRANT ALL ON TABLE public.profiles TO service_role;
GRANT ALL ON TABLE public.attendance_logs TO service_role;
GRANT ALL ON TABLE public.requests TO service_role;
GRANT ALL ON TABLE public.push_subscriptions TO service_role;
GRANT ALL ON TABLE public.push_notification_logs TO service_role;

DO $$
BEGIN
  IF to_regclass('public.email_verifications') IS NOT NULL THEN
    EXECUTE 'GRANT ALL ON TABLE public.email_verifications TO service_role';
    EXECUTE 'REVOKE ALL ON TABLE public.email_verifications FROM anon, authenticated';
  END IF;
END $$;

-- Ensure platform_settings is read-only for non-super_admin client roles
REVOKE INSERT, UPDATE, DELETE ON TABLE public.platform_settings FROM anon;
GRANT SELECT ON TABLE public.platform_settings TO anon, authenticated;
