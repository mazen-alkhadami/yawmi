-- Yawmi v2.0: Security PIN Hash on public.profiles
-- Stores the SHA-256 hashed 4-digit security PIN for mandatory quick lock & auto-lock.

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS security_pin_hash TEXT DEFAULT NULL;
