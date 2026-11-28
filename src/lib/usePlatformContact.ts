"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";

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

export interface GlobalAnnouncementConfig {
  active: boolean;
  title: string;
  body: string;
  severity: "info" | "warning" | "urgent";
}

export interface PlatformContactInfo {
  whatsappUrl: string;
  supportEmail: string;
  maintenanceMode: boolean;
  maintenanceMessage: string;
  globalAnnouncement: GlobalAnnouncementConfig;
  pricingConfig: PricingConfig;
  loaded: boolean;
}

const CACHE_KEY = "yawmi_platform_config_cache_v3";

function normalizeTier(raw: any, fallback: PlanTierConfig): PlanTierConfig {
  return {
    monthly: raw?.monthly !== undefined && raw?.monthly !== null ? Number(raw.monthly) : fallback.monthly,
    annual: raw?.annual !== undefined && raw?.annual !== null ? Number(raw.annual) : fallback.annual,
    max_employees: Number(raw?.max_employees) > 0 ? Number(raw.max_employees) : fallback.max_employees,
    max_branches: Number(raw?.max_branches) > 0 ? Number(raw.max_branches) : fallback.max_branches,
    features_ar: Array.isArray(raw?.features_ar) && raw.features_ar.length > 0 ? raw.features_ar : fallback.features_ar,
    features_en: Array.isArray(raw?.features_en) && raw.features_en.length > 0 ? raw.features_en : fallback.features_en,
  };
}

export function normalizePricingConfig(raw: any): PricingConfig {
  return {
    starter: normalizeTier(raw?.starter, DEFAULT_PRICING_CONFIG.starter),
    pro: normalizeTier(raw?.pro, DEFAULT_PRICING_CONFIG.pro),
    enterprise: normalizeTier(raw?.enterprise, DEFAULT_PRICING_CONFIG.enterprise),
  };
}

const DEFAULT_INFO: PlatformContactInfo = {
  whatsappUrl: "",
  supportEmail: "",
  maintenanceMode: false,
  maintenanceMessage: "نجري تحديثاً سريعاً لتحسين الأداء، نعود خلال دقائق.",
  globalAnnouncement: {
    active: false,
    title: "",
    body: "",
    severity: "info",
  },
  pricingConfig: DEFAULT_PRICING_CONFIG,
  loaded: false,
};

/**
 * Fetches dynamic contact channels, maintenance mode, global broadcast, and pricing_config
 * from public.platform_settings with localStorage SWR caching.
 */
export function usePlatformContact(): PlatformContactInfo {
  const [info, setInfo] = useState<PlatformContactInfo>(DEFAULT_INFO);

  useEffect(() => {
    let active = true;
    try {
      const raw = localStorage.getItem(CACHE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed.whatsappUrl === "string") {
          setInfo({ ...DEFAULT_INFO, ...parsed, loaded: false });
        }
      }
    } catch {
      // ignore storage errors
    }

    const fetchConfig = async () => {
      try {
        const supabase = createClient();
        const { data } = await supabase
          .from("platform_settings")
          .select(
            "support_whatsapp, support_email, maintenance_mode, maintenance_message, global_announcement_active, global_announcement_title, global_announcement_body, global_announcement_severity, pricing_config"
          )
          .eq("id", 1)
          .maybeSingle();

        if (!active || !data) return;
        const cleanWa = (data.support_whatsapp || "").replace(/[^\d]/g, "");
        const next: PlatformContactInfo = {
          whatsappUrl: cleanWa ? `https://wa.me/${cleanWa}` : "",
          supportEmail: (data.support_email || "").trim(),
          maintenanceMode: Boolean(data.maintenance_mode),
          maintenanceMessage:
            (data.maintenance_message || "").trim() ||
            "نجري تحديثاً سريعاً لتحسين الأداء، نعود خلال دقائق.",
          globalAnnouncement: {
            active: Boolean(data.global_announcement_active),
            title: (data.global_announcement_title || "").trim(),
            body: (data.global_announcement_body || "").trim(),
            severity:
              data.global_announcement_severity === "warning" ||
              data.global_announcement_severity === "urgent"
                ? data.global_announcement_severity
                : "info",
          },
          pricingConfig: normalizePricingConfig(data.pricing_config),
          loaded: true,
        };
        setInfo(next);
        try {
          localStorage.setItem(CACHE_KEY, JSON.stringify(next));
        } catch {
          // ignore
        }
      } catch {
        if (active) setInfo((prev) => ({ ...prev, loaded: true }));
      }
    };

    fetchConfig();
    return () => {
      active = false;
    };
  }, []);

  return info;
}
