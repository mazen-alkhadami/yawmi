export interface PlanTierConfig {
  monthly: number;
  annual: number;
  max_employees: number;
  max_branches: number;
  features_ar: string[];
  features_en: string[];
}

export interface PricingConfig {
  starter: PlanTierConfig;
  pro: PlanTierConfig;
  enterprise: PlanTierConfig;
}

export const DEFAULT_PRICING_CONFIG: PricingConfig = {
  starter: {
    monthly: 0,
    annual: 0,
    max_employees: 5,
    max_branches: 1,
    features_ar: ["فرع واحد رئيسي", "حتى 5 موظفين", "كشك الباركود الحي وGPS"],
    features_en: ["1 Branch", "Up to 5 Employees", "Dynamic QR Kiosk & GPS"],
  },
  pro: {
    monthly: 149,
    annual: 1490,
    max_employees: 50,
    max_branches: 5,
    features_ar: ["حتى 5 فروع تشغيلية", "حتى 50 موظفاً", "تقارير PDF/Excel وبوابة المشرف"],
    features_en: ["Up to 5 Branches", "Up to 50 Employees", "PDF/Excel Reports & Supervisor Portal"],
  },
  enterprise: {
    monthly: 349,
    annual: 3490,
    max_employees: 999,
    max_branches: 99,
    features_ar: ["فروع غير محدودة", "سعة موظفين مفتوحة", "تخصيص الهوية والدعم المباشر"],
    features_en: ["Unlimited Branches", "Unlimited Employees", "Full Branding & Priority Support"],
  },
};

function normalizeTier(raw: any, fallback: PlanTierConfig): PlanTierConfig {
  const monthlyNum = Number(raw?.monthly);
  const annualNum = Number(raw?.annual);
  const maxEmpNum = Number(raw?.max_employees);
  const maxBrNum = Number(raw?.max_branches);

  return {
    monthly:
      raw?.monthly !== undefined && raw?.monthly !== null && raw?.monthly !== "" && !Number.isNaN(monthlyNum) && monthlyNum >= 0
        ? monthlyNum
        : fallback.monthly,
    annual:
      raw?.annual !== undefined && raw?.annual !== null && raw?.annual !== "" && !Number.isNaN(annualNum) && annualNum >= 0
        ? annualNum
        : fallback.annual,
    max_employees: !Number.isNaN(maxEmpNum) && maxEmpNum > 0 ? Math.round(maxEmpNum) : fallback.max_employees,
    max_branches: !Number.isNaN(maxBrNum) && maxBrNum > 0 ? Math.round(maxBrNum) : fallback.max_branches,
    features_ar:
      Array.isArray(raw?.features_ar) && raw.features_ar.length > 0
        ? raw.features_ar.map((x: any) => String(x || "").trim()).filter(Boolean)
        : fallback.features_ar,
    features_en:
      Array.isArray(raw?.features_en) && raw.features_en.length > 0
        ? raw.features_en.map((x: any) => String(x || "").trim()).filter(Boolean)
        : fallback.features_en,
  };
}

export function normalizePricingConfig(raw: any): PricingConfig {
  const safeRaw = raw && typeof raw === "object" ? raw : {};
  return {
    starter: normalizeTier(safeRaw.starter, DEFAULT_PRICING_CONFIG.starter),
    pro: normalizeTier(safeRaw.pro, DEFAULT_PRICING_CONFIG.pro),
    enterprise: normalizeTier(safeRaw.enterprise, DEFAULT_PRICING_CONFIG.enterprise),
  };
}
