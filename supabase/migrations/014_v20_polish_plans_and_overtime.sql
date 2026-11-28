-- Migration 014: Yawmi v2.0 Polish — Daily Required Hours, Per-Company Plan Overrides & Full Pricing Config

-- 1. Add daily_required_hours & flexible per-company limit overrides to public.companies
ALTER TABLE public.companies
  ADD COLUMN IF NOT EXISTS daily_required_hours NUMERIC(4,2) NOT NULL DEFAULT 8.0,
  ADD COLUMN IF NOT EXISTS custom_max_employees INTEGER DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS custom_max_branches INTEGER DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS custom_plan_notes TEXT DEFAULT NULL;

-- 2. Upgrade default pricing_config in public.platform_settings to include starter, pro, enterprise limits & features
ALTER TABLE public.platform_settings
  ALTER COLUMN pricing_config SET DEFAULT '{
    "starter": {
      "monthly": 0,
      "annual": 0,
      "max_employees": 5,
      "max_branches": 1,
      "features_ar": ["فرع واحد رئيسي", "حتى 5 موظفين", "كشك الباركود الحي وGPS"],
      "features_en": ["1 Branch", "Up to 5 Employees", "Dynamic QR Kiosk & GPS"]
    },
    "pro": {
      "monthly": 149,
      "annual": 1490,
      "max_employees": 50,
      "max_branches": 5,
      "features_ar": ["حتى 5 فروع تشغيلية", "حتى 50 موظفاً", "تقارير PDF/Excel وبوابة المشرف"],
      "features_en": ["Up to 5 Branches", "Up to 50 Employees", "PDF/Excel Reports & Supervisor Portal"]
    },
    "enterprise": {
      "monthly": 349,
      "annual": 3490,
      "max_employees": 999,
      "max_branches": 99,
      "features_ar": ["فروع غير محدودة", "سعة موظفين مفتوحة", "تخصيص الهوية والدعم المباشر"],
      "features_en": ["Unlimited Branches", "Unlimited Employees", "Full Branding & Priority Support"]
    }
  }'::jsonb;
