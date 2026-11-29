-- Yawmi v2.0: Pre-Registration Email OTP Verification
CREATE TABLE IF NOT EXISTS public.email_verifications (
  email TEXT PRIMARY KEY,
  otp_hash TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  last_sent_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  verified_at TIMESTAMPTZ DEFAULT NULL
);

ALTER TABLE public.email_verifications ENABLE ROW LEVEL SECURITY;

GRANT ALL ON TABLE public.email_verifications TO service_role;
