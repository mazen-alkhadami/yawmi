import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getRequiredPlan, hasFeature, PlanFeatureKey } from "@/lib/planFeatures";

const MANAGER_ROLES = new Set(["company_admin", "company_manager", "super_admin"]);

export async function POST(request: Request) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "غير مصرح لك بالوصول." }, { status: 401 });
    }

    const { data: caller } = await supabase
      .from("profiles")
      .select("id, role, company_id")
      .eq("id", user.id)
      .maybeSingle();

    if (!caller || !caller.company_id || !MANAGER_ROLES.has(caller.role)) {
      return NextResponse.json({ error: "صلاحية غير كافية." }, { status: 403 });
    }

    const admin = createAdminClient();
    if (!admin) {
      return NextResponse.json({ error: "خطأ في تهيئة الخادم." }, { status: 503 });
    }

    const { data: company } = await admin
      .from("companies")
      .select("id, plan")
      .eq("id", caller.company_id)
      .maybeSingle();

    if (!company) {
      return NextResponse.json({ error: "لم يتم العثور على الشركة." }, { status: 404 });
    }

    const body = await request.json().catch(() => ({}));
    const action = body?.action as string;

    const requirePlanFeature = (feature: PlanFeatureKey) => {
      if (!hasFeature(company.plan, feature)) {
        const requiredPlan = getRequiredPlan(feature);
        return NextResponse.json(
          {
            code: "UPGRADE_REQUIRED",
            requiredPlan,
            error: `هذه الميزة تتطلب ترقية الباقة إلى ${
              requiredPlan === "enterprise" ? "باقة المنشآت الكبرى" : "الباقة المتقدمة"
            }.`,
          },
          { status: 403 }
        );
      }
      return null;
    };

    if (action === "close_month") {
      const denied = requirePlanFeature("month_lock");
      if (denied) return denied;

      const { monthStatusId, branchId, month, year, isExceptional, closeNote } = body;
      if (monthStatusId) {
        const { error } = await admin
          .from("monthly_reports")
          .update({
            status: "closed",
            closed_by: caller.id,
            closed_at: new Date().toISOString(),
            is_exceptional_close: Boolean(isExceptional),
            close_note: isExceptional ? String(closeNote || "").trim() || null : null,
          })
          .eq("id", monthStatusId)
          .eq("company_id", company.id);
        if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      } else {
        const { error } = await admin.from("monthly_reports").insert({
          company_id: company.id,
          branch_id: branchId || null,
          month: Number(month),
          year: Number(year),
          status: "closed",
          closed_by: caller.id,
          closed_at: new Date().toISOString(),
          is_exceptional_close: Boolean(isExceptional),
          close_note: isExceptional ? String(closeNote || "").trim() || null : null,
        });
        if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      }
      return NextResponse.json({ ok: true });
    }

    if (action === "update_branding") {
      const denied = requirePlanFeature("custom_branding");
      if (denied) return denied;

      const payload = body?.payload || {};
      const { data, error } = await admin
        .from("companies")
        .update({
          name: String(payload.name || "").trim(),
          phone: payload.phone ? String(payload.phone).trim() : null,
          email: payload.email ? String(payload.email).trim() : null,
          commercial_register: payload.commercial_register ? String(payload.commercial_register).trim() : null,
          address: payload.address ? String(payload.address).trim() : null,
          logo_url: payload.logo_url ? String(payload.logo_url).trim() : null,
          daily_required_hours: Number(payload.daily_required_hours) > 0 ? Number(payload.daily_required_hours) : 8,
          primary_color: payload.primary_color || "#4F46E5",
        })
        .eq("id", company.id)
        .select(
          "id, name, primary_color, logo_url, phone, email, commercial_register, address, daily_required_hours, custom_max_branches, custom_max_employees, custom_plan_notes, invite_code, plan, max_branches, max_employees, status, subscription_ends_at"
        )
        .single();

      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      return NextResponse.json({ ok: true, data });
    }

    if (action === "assign_supervisor") {
      const denied = requirePlanFeature("supervisor_portal");
      if (denied) return denied;
      return NextResponse.json({ ok: true });
    }

    if (action === "reset_device") {
      const denied = requirePlanFeature("device_binding_audit");
      if (denied) return denied;

      const employeeId = typeof body?.employeeId === "string" ? body.employeeId.trim() : "";
      if (!employeeId) {
        return NextResponse.json({ error: "معرّف الموظف مطلوب." }, { status: 400 });
      }
      const { error } = await admin
        .from("profiles")
        .update({ device_id: null })
        .eq("id", employeeId)
        .eq("company_id", company.id);
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      return NextResponse.json({ ok: true });
    }

    return NextResponse.json({ error: "إجراء غير مدعوم." }, { status: 400 });
  } catch (err: any) {
    console.error("Plan action API error:", err);
    return NextResponse.json({ error: err?.message || "Server error" }, { status: 500 });
  }
}
