import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { DEFAULT_PRICING_CONFIG } from "@/lib/usePlatformContact";

const ALLOWED_PLANS = new Set(["starter", "pro", "business"]);
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function toNonNegativeNumber(val: unknown, fallback: number): number {
  const num = Number(val);
  if (val === "" || val === null || val === undefined || Number.isNaN(num) || num < 0) {
    return fallback;
  }
  return num;
}

function toPositiveInt(val: unknown, fallback: number): number {
  const num = Math.round(Number(val));
  if (Number.isNaN(num) || num < 1) return fallback;
  return num;
}

export async function POST(request: Request) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "غير مصرح لك بالوصول." }, { status: 401 });
    }

    const { data: callerProfile } = await supabase
      .from("profiles")
      .select("role")
      .eq("id", user.id)
      .maybeSingle();

    if (callerProfile?.role !== "super_admin") {
      return NextResponse.json(
        { error: "هذه الصلاحية مخصصة لمدير النظام (Super Admin) فقط." },
        { status: 403 }
      );
    }

    const admin = createAdminClient();
    if (!admin) {
      return NextResponse.json(
        { error: "مفتاح الخادم (SUPABASE_SERVICE_ROLE_KEY) غير مهيأ." },
        { status: 503 }
      );
    }

    const body = await request.json().catch(() => ({}));
    const action = body?.action;

    if (action === "update_platform_settings") {
      const s = body?.settings || {};
      const pricing = s.pricing_config || {};

      const normalizeFeatures = (raw: unknown, fallback: string[]): string[] => {
        if (Array.isArray(raw)) {
          const cleaned = raw.map((x) => String(x || "").trim()).filter(Boolean);
          return cleaned.length > 0 ? cleaned : fallback;
        }
        if (typeof raw === "string") {
          const cleaned = raw.split("\n").map((x) => x.trim()).filter(Boolean);
          return cleaned.length > 0 ? cleaned : fallback;
        }
        return fallback;
      };

      const payload = {
        commercial_reg_number:
          typeof s.commercial_reg_number === "string" && s.commercial_reg_number.trim()
            ? s.commercial_reg_number.trim()
            : null,
        freelance_cert_number:
          typeof s.freelance_cert_number === "string" && s.freelance_cert_number.trim()
            ? s.freelance_cert_number.trim()
            : null,
        sbc_verification_url:
          typeof s.sbc_verification_url === "string" && s.sbc_verification_url.trim()
            ? s.sbc_verification_url.trim()
            : null,
        support_whatsapp:
          typeof s.support_whatsapp === "string" && s.support_whatsapp.trim()
            ? s.support_whatsapp.trim()
            : null,
        support_email:
          typeof s.support_email === "string" && s.support_email.trim()
            ? s.support_email.trim()
            : null,
        bank_transfer_details: {
          bank_name: String(s.bank_transfer_details?.bank_name || "").trim(),
          account_name: String(s.bank_transfer_details?.account_name || "").trim(),
          account_number: String(s.bank_transfer_details?.account_number || "").trim(),
          iban: String(s.bank_transfer_details?.iban || "").trim(),
        },
        maintenance_mode: Boolean(s.maintenance_mode),
        maintenance_message:
          typeof s.maintenance_message === "string" && s.maintenance_message.trim()
            ? s.maintenance_message.trim()
            : "نجري تحديثاً سريعاً لتحسين الأداء، نعود خلال دقائق.",
        global_announcement_active: Boolean(s.global_announcement_active),
        global_announcement_title:
          typeof s.global_announcement_title === "string" && s.global_announcement_title.trim()
            ? s.global_announcement_title.trim()
            : null,
        global_announcement_body:
          typeof s.global_announcement_body === "string" && s.global_announcement_body.trim()
            ? s.global_announcement_body.trim()
            : null,
        global_announcement_severity: ["info", "warning", "urgent"].includes(s.global_announcement_severity)
          ? s.global_announcement_severity
          : "info",
        pricing_config: {
          starter: {
            monthly: toNonNegativeNumber(pricing.starter?.monthly, DEFAULT_PRICING_CONFIG.starter.monthly),
            annual: toNonNegativeNumber(pricing.starter?.annual, DEFAULT_PRICING_CONFIG.starter.annual),
            max_branches: toPositiveInt(pricing.starter?.max_branches, DEFAULT_PRICING_CONFIG.starter.max_branches),
            max_employees: toPositiveInt(pricing.starter?.max_employees, DEFAULT_PRICING_CONFIG.starter.max_employees),
            features_ar: normalizeFeatures(pricing.starter?.features_ar, DEFAULT_PRICING_CONFIG.starter.features_ar),
            features_en: normalizeFeatures(pricing.starter?.features_en, DEFAULT_PRICING_CONFIG.starter.features_en),
          },
          pro: {
            monthly: toNonNegativeNumber(pricing.pro?.monthly, DEFAULT_PRICING_CONFIG.pro.monthly),
            annual: toNonNegativeNumber(pricing.pro?.annual, DEFAULT_PRICING_CONFIG.pro.annual),
            max_branches: toPositiveInt(pricing.pro?.max_branches, DEFAULT_PRICING_CONFIG.pro.max_branches),
            max_employees: toPositiveInt(pricing.pro?.max_employees, DEFAULT_PRICING_CONFIG.pro.max_employees),
            features_ar: normalizeFeatures(pricing.pro?.features_ar, DEFAULT_PRICING_CONFIG.pro.features_ar),
            features_en: normalizeFeatures(pricing.pro?.features_en, DEFAULT_PRICING_CONFIG.pro.features_en),
          },
          enterprise: {
            monthly: toNonNegativeNumber(pricing.enterprise?.monthly, DEFAULT_PRICING_CONFIG.enterprise.monthly),
            annual: toNonNegativeNumber(pricing.enterprise?.annual, DEFAULT_PRICING_CONFIG.enterprise.annual),
            max_branches: toPositiveInt(pricing.enterprise?.max_branches, DEFAULT_PRICING_CONFIG.enterprise.max_branches),
            max_employees: toPositiveInt(pricing.enterprise?.max_employees, DEFAULT_PRICING_CONFIG.enterprise.max_employees),
            features_ar: normalizeFeatures(pricing.enterprise?.features_ar, DEFAULT_PRICING_CONFIG.enterprise.features_ar),
            features_en: normalizeFeatures(pricing.enterprise?.features_en, DEFAULT_PRICING_CONFIG.enterprise.features_en),
          },
        },
        updated_at: new Date().toISOString(),
      };

      // Find existing platform_settings row reliably
      const targetId =
        typeof body?.id === "string" && UUID_REGEX.test(body.id) ? body.id : null;

      let existingId = targetId;
      if (!existingId) {
        const { data: existingRow } = await admin
          .from("platform_settings")
          .select("id")
          .limit(1)
          .maybeSingle();
        existingId = existingRow?.id || null;
      }

      if (existingId) {
        const { data: updated, error } = await admin
          .from("platform_settings")
          .update(payload)
          .eq("id", existingId)
          .select("*")
          .single();

        if (error) {
          return NextResponse.json({ error: error.message }, { status: 500 });
        }
        return NextResponse.json({ ok: true, data: updated });
      } else {
        const { data: inserted, error } = await admin
          .from("platform_settings")
          .insert(payload)
          .select("*")
          .single();

        if (error) {
          return NextResponse.json({ error: error.message }, { status: 500 });
        }
        return NextResponse.json({ ok: true, data: inserted });
      }
    }

    if (action === "update_company_plan") {
      const companyId = typeof body?.companyId === "string" ? body.companyId.trim() : "";
      const plan = typeof body?.plan === "string" ? body.plan.trim() : "";

      if (!UUID_REGEX.test(companyId)) {
        return NextResponse.json({ error: "معرّف الشركة غير صالح." }, { status: 400 });
      }
      if (!ALLOWED_PLANS.has(plan)) {
        return NextResponse.json({ error: "نوع الباقة غير صالح." }, { status: 400 });
      }

      const maxBranches = toPositiveInt(body?.max_branches, 1);
      const maxEmployees = toPositiveInt(body?.max_employees, 5);
      const customMaxBranches =
        body?.custom_max_branches !== null &&
        body?.custom_max_branches !== undefined &&
        String(body.custom_max_branches).trim() !== ""
          ? toPositiveInt(body.custom_max_branches, maxBranches)
          : null;
      const customMaxEmployees =
        body?.custom_max_employees !== null &&
        body?.custom_max_employees !== undefined &&
        String(body.custom_max_employees).trim() !== ""
          ? toPositiveInt(body.custom_max_employees, maxEmployees)
          : null;
      const customPlanNotes =
        typeof body?.custom_plan_notes === "string" && body.custom_plan_notes.trim()
          ? body.custom_plan_notes.trim()
          : null;
      const subscriptionEndsAt =
        typeof body?.subscription_ends_at === "string" && body.subscription_ends_at.trim()
          ? body.subscription_ends_at.trim()
          : null;

      const { data: updatedCompany, error } = await admin
        .from("companies")
        .update({
          plan,
          max_branches: maxBranches,
          max_employees: maxEmployees,
          custom_max_branches: customMaxBranches,
          custom_max_employees: customMaxEmployees,
          custom_plan_notes: customPlanNotes,
          subscription_ends_at: subscriptionEndsAt,
        })
        .eq("id", companyId)
        .select("*")
        .single();

      if (error) {
        return NextResponse.json({ error: error.message }, { status: 500 });
      }

      return NextResponse.json({ ok: true, data: updatedCompany });
    }

    return NextResponse.json({ error: "إجراء غير مدعوم." }, { status: 400 });
  } catch (err: any) {
    console.error("HQ plans API error:", err);
    return NextResponse.json(
      { error: err?.message || "حدث خطأ أثناء حفظ بيانات الباقات." },
      { status: 500 }
    );
  }
}
