-- Migration 015: Yawmi v2.0 — 4-Step Company Onboarding Wizard

ALTER TABLE public.companies
  ADD COLUMN IF NOT EXISTS onboarding_completed BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS timezone TEXT NOT NULL DEFAULT 'Asia/Riyadh';

-- Backfill existing companies so they are not interrupted by the onboarding wizard
UPDATE public.companies
SET onboarding_completed = true
WHERE onboarding_completed = false;
