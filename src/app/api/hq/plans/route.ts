import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { normalizePricingConfig } from "@/lib/pricingConfig";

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
      const incomingPricing = s.pricing_config || {};

      // Fetch existing canonical platform_settings row consistently
      const { data: existingRow, error: fetchErr } = await admin
        .from("platform_settings")
        .select("id, pricing_config")
        .order("updated_at", { ascending: false })
        .limit(1)
        .maybeSingle();

      if (fetchErr) {
        return NextResponse.json({ error: fetchErr.message }, { status: 500 });
      }

      const existingPricing = normalizePricingConfig(existingRow?.pricing_config);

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

      const mergedPricing = normalizePricingConfig({
        starter: {
          monthly: toNonNegativeNumber(incomingPricing.starter?.monthly, existingPricing.starter.monthly),
          annual: toNonNegativeNumber(incomingPricing.starter?.annual, existingPricing.starter.annual),
          max_branches: toPositiveInt(incomingPricing.starter?.max_branches, existingPricing.starter.max_branches),
          max_employees: toPositiveInt(incomingPricing.starter?.max_employees, existingPricing.starter.max_employees),
          features_ar: normalizeFeatures(incomingPricing.starter?.features_ar, existingPricing.starter.features_ar),
          features_en: normalizeFeatures(incomingPricing.starter?.features_en, existingPricing.starter.features_en),
        },
        pro: {
          monthly: toNonNegativeNumber(incomingPricing.pro?.monthly, existingPricing.pro.monthly),
          annual: toNonNegativeNumber(incomingPricing.pro?.annual, existingPricing.pro.annual),
          max_branches: toPositiveInt(incomingPricing.pro?.max_branches, existingPricing.pro.max_branches),
          max_employees: toPositiveInt(incomingPricing.pro?.max_employees, existingPricing.pro.max_employees),
          features_ar: normalizeFeatures(incomingPricing.pro?.features_ar, existingPricing.pro.features_ar),
          features_en: normalizeFeatures(incomingPricing.pro?.features_en, existingPricing.pro.features_en),
        },
        enterprise: {
          monthly: toNonNegativeNumber(incomingPricing.enterprise?.monthly, existingPricing.enterprise.monthly),
          annual: toNonNegativeNumber(incomingPricing.enterprise?.annual, existingPricing.enterprise.annual),
          max_branches: toPositiveInt(incomingPricing.enterprise?.max_branches, existingPricing.enterprise.max_branches),
          max_employees: toPositiveInt(incomingPricing.enterprise?.max_employees, existingPricing.enterprise.max_employees),
          features_ar: normalizeFeatures(incomingPricing.enterprise?.features_ar, existingPricing.enterprise.features_ar),
          features_en: normalizeFeatures(incomingPricing.enterprise?.features_en, existingPricing.enterprise.features_en),
        },
      });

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
        pricing_config: mergedPricing,
        updated_at: new Date().toISOString(),
      };

      const existingId =
        existingRow?.id !== undefined && existingRow?.id !== null
          ? existingRow.id
          : body?.id !== undefined && body?.id !== null && String(body.id).trim() !== ""
          ? body.id
          : null;

      if (existingId !== null) {
        const { data: updated, error } = await admin
          .from("platform_settings")
          .update(payload)
          .eq("id", existingId)
          .select("*")
          .single();

        if (error || !updated) {
          return NextResponse.json(
            { error: error?.message || "تعذر تحديث سجل إعدادات المنصة (لم يتم تعديل أي صف)." },
            { status: 500 }
          );
        }
        return NextResponse.json({
          ok: true,
          data: {
            ...updated,
            pricing_config: normalizePricingConfig(updated.pricing_config),
          },
        });
      } else {
        const { data: inserted, error } = await admin
          .from("platform_settings")
          .insert(payload)
          .select("*")
          .single();

        if (error || !inserted) {
          return NextResponse.json(
            { error: error?.message || "تعذر إنشاء سجل إعدادات المنصة." },
            { status: 500 }
          );
        }
        return NextResponse.json({
          ok: true,
          data: {
            ...inserted,
            pricing_config: normalizePricingConfig(inserted.pricing_config),
          },
        });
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
