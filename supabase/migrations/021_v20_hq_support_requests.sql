-- Yawmi v2.0: Company Change / Reactivation / Support Requests (Manager -> Super Admin HQ)

CREATE TABLE IF NOT EXISTS public.hq_support_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  request_type TEXT NOT NULL CHECK (request_type IN ('reactivation', 'profile_change', 'plan_exception', 'other')),
  subject TEXT NOT NULL,
  details TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'completed', 'rejected')),
  admin_note TEXT DEFAULT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_hq_support_requests_company_id ON public.hq_support_requests(company_id);
CREATE INDEX IF NOT EXISTS idx_hq_support_requests_status ON public.hq_support_requests(status);

ALTER TABLE public.hq_support_requests ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'hq_support_requests' AND policyname = 'Managers can view own company hq_support_requests'
  ) THEN
    CREATE POLICY "Managers can view own company hq_support_requests"
      ON public.hq_support_requests FOR SELECT
      USING (
        company_id IN (
          SELECT p.company_id FROM public.profiles p
          WHERE p.id = auth.uid() AND p.role IN ('company_manager', 'company_admin')
        )
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'hq_support_requests' AND policyname = 'Managers can create own company hq_support_requests'
  ) THEN
    CREATE POLICY "Managers can create own company hq_support_requests"
      ON public.hq_support_requests FOR INSERT
      WITH CHECK (
        user_id = auth.uid()
        AND company_id IN (
          SELECT p.company_id FROM public.profiles p
          WHERE p.id = auth.uid() AND p.role IN ('company_manager', 'company_admin')
        )
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'hq_support_requests' AND policyname = 'Super admins can manage all hq_support_requests'
  ) THEN
    CREATE POLICY "Super admins can manage all hq_support_requests"
      ON public.hq_support_requests FOR ALL
      USING (
        EXISTS (
          SELECT 1 FROM public.profiles p
          WHERE p.id = auth.uid() AND p.role = 'super_admin'
        )
      );
  END IF;
END $$;

GRANT ALL ON TABLE public.hq_support_requests TO service_role;
GRANT SELECT, INSERT ON TABLE public.hq_support_requests TO authenticated;
