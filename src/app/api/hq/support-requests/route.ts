import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { sendPushNotification } from "@/lib/push/sendPush";

export const dynamic = "force-dynamic";

const MANAGER_ROLES = new Set(["company_manager", "company_admin"]);
const ALLOWED_TYPES = new Set(["reactivation", "profile_change", "plan_exception", "other"]);
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const NO_CACHE_HEADERS = {
  "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate",
  Pragma: "no-cache",
  Expires: "0",
};

export async function GET() {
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
      .select("role, company_id")
      .eq("id", user.id)
      .maybeSingle();

    if (!caller) {
      return NextResponse.json({ error: "لم يتم العثور على الملف الشخصي." }, { status: 403 });
    }

    const admin = createAdminClient();
    if (!admin) {
      return NextResponse.json({ error: "خطأ في تهيئة الخادم." }, { status: 503 });
    }

    if (caller.role === "super_admin") {
      const { data: rawReqs, error } = await admin
        .from("hq_support_requests")
        .select("*")
        .order("created_at", { ascending: false });

      if (error) return NextResponse.json({ error: error.message }, { status: 500 });

      const rows = rawReqs || [];
      const companyIds = Array.from(new Set(rows.map((r: any) => r.company_id).filter(Boolean)));
      const userIds = Array.from(new Set(rows.map((r: any) => r.user_id).filter(Boolean)));

      const [compsRes, profsRes] = await Promise.all([
        companyIds.length > 0
          ? admin.from("companies").select("id, name, status, plan").in("id", companyIds)
          : Promise.resolve({ data: [] }),
        userIds.length > 0
          ? admin.from("profiles").select("id, full_name, email").in("id", userIds)
          : Promise.resolve({ data: [] }),
      ]);

      const companyMap = new Map((compsRes.data || []).map((c: any) => [c.id, c]));
      const profileMap = new Map((profsRes.data || []).map((p: any) => [p.id, p]));

      const enriched = rows.map((r: any) => ({
        ...r,
        company: companyMap.get(r.company_id) || null,
        requester: profileMap.get(r.user_id) || null,
      }));

      return NextResponse.json(
        { ok: true, requests: enriched, data: enriched },
        { headers: NO_CACHE_HEADERS }
      );
    }

    if (MANAGER_ROLES.has(caller.role) && caller.company_id) {
      const { data, error } = await admin
        .from("hq_support_requests")
        .select("*")
        .eq("company_id", caller.company_id)
        .order("created_at", { ascending: false });

      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      const rows = data || [];
      return NextResponse.json(
        { ok: true, requests: rows, data: rows },
        { headers: NO_CACHE_HEADERS }
      );
    }

    return NextResponse.json({ error: "غير مصرح لك بالوصول." }, { status: 403 });
  } catch (err: any) {
    console.error("HQ support requests GET error:", err);
    return NextResponse.json({ error: err?.message || "Server error" }, { status: 500 });
  }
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

    const { data: caller } = await supabase
      .from("profiles")
      .select("role, company_id")
      .eq("id", user.id)
      .maybeSingle();

    if (!caller || !caller.company_id || !MANAGER_ROLES.has(caller.role)) {
      return NextResponse.json(
        { error: "هذه الميزة مخصصة لمديري المنشآت فقط." },
        { status: 403 }
      );
    }

    const body = await request.json().catch(() => ({}));
    const requestType = typeof body?.request_type === "string" ? body.request_type.trim() : "";
    const subject = typeof body?.subject === "string" ? body.subject.trim() : "";
    const details = typeof body?.details === "string" ? body.details.trim() : "";

    if (!ALLOWED_TYPES.has(requestType)) {
      return NextResponse.json({ error: "نوع الطلب غير صالح." }, { status: 400 });
    }
    if (!subject || subject.length < 3) {
      return NextResponse.json({ error: "يرجى كتابة عنوان واضح للطلب." }, { status: 400 });
    }
    if (!details || details.length < 5) {
      return NextResponse.json({ error: "يرجى كتابة تفاصيل الطلب." }, { status: 400 });
    }

    const admin = createAdminClient();
    if (!admin) {
      return NextResponse.json({ error: "خطأ في تهيئة الخادم." }, { status: 503 });
    }

    // Prevent duplicate pending reactivation requests for the same company
    if (requestType === "reactivation") {
      const { data: existingPending } = await admin
        .from("hq_support_requests")
        .select("id")
        .eq("company_id", caller.company_id)
        .eq("request_type", "reactivation")
        .eq("status", "pending")
        .limit(1)
        .maybeSingle();

      if (existingPending) {
        return NextResponse.json(
          { error: "لديك طلب إعادة تنشيط قيد المراجعة بالفعل. يرجى انتظار رد إدارة المنصة." },
          { status: 409 }
        );
      }
    }

    const { data: inserted, error } = await admin
      .from("hq_support_requests")
      .insert({
        company_id: caller.company_id,
        user_id: user.id,
        request_type: requestType,
        subject,
        details,
        status: "pending",
      })
      .select("*")
      .single();

    if (error || !inserted) {
      return NextResponse.json(
        { error: error?.message || "تعذر إرسال الطلب." },
        { status: 500 }
      );
    }

    // Non-blocking Web Push notification to all Super Admins
    try {
      const [{ data: compRow }, { data: superAdmins }] = await Promise.all([
        admin.from("companies").select("name").eq("id", caller.company_id).maybeSingle(),
        admin.from("profiles").select("id").eq("role", "super_admin"),
      ]);
      const companyName = compRow?.name || "منشأة";
      const superAdminIds = (superAdmins || []).map((s: any) => s.id).filter(Boolean);
      if (superAdminIds.length > 0) {
        await sendPushNotification(
          { userIds: superAdminIds },
          {
            title: `طلب جديد من منشأة: ${companyName}`,
            body: subject,
            url: "/hq?tab=support",
            category: "hq_support_request",
          }
        );
      }
    } catch {
      // Push failure must never fail request creation
    }

    return NextResponse.json({ ok: true, data: inserted });
  } catch (err: any) {
    console.error("HQ support requests POST error:", err);
    return NextResponse.json({ error: err?.message || "Server error" }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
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
      .select("role")
      .eq("id", user.id)
      .maybeSingle();

    if (caller?.role !== "super_admin") {
      return NextResponse.json(
        { error: "هذه الصلاحية مخصصة لمدير النظام (Super Admin) فقط." },
        { status: 403 }
      );
    }

    const body = await request.json().catch(() => ({}));
    const id = typeof body?.id === "string" ? body.id.trim() : "";
    const action = typeof body?.action === "string" ? body.action.trim() : "";
    const status = action === "auto_apply" ? "completed" : body?.status;
    const adminNote = typeof body?.admin_note === "string" ? body.admin_note.trim() || null : null;
    const reactivateCompanyFlag = Boolean(body?.reactivate_company);

    if (!UUID_REGEX.test(id)) {
      return NextResponse.json({ error: "معرّف الطلب غير صالح." }, { status: 400 });
    }
    if (status !== "completed" && status !== "rejected") {
      return NextResponse.json({ error: "حالة الطلب غير صالحة." }, { status: 400 });
    }

    const admin = createAdminClient();
    if (!admin) {
      return NextResponse.json({ error: "خطأ في تهيئة الخادم." }, { status: 503 });
    }

    const { data: existingReq } = await admin
      .from("hq_support_requests")
      .select("*")
      .eq("id", id)
      .maybeSingle();

    if (!existingReq) {
      return NextResponse.json({ error: "لم يتم العثور على الطلب." }, { status: 404 });
    }

    const shouldReactivate =
      status === "completed" &&
      (reactivateCompanyFlag ||
        (action === "auto_apply" && existingReq.request_type === "reactivation"));

    const { data: updatedReq, error } = await admin
      .from("hq_support_requests")
      .update({
        status,
        admin_note: adminNote ?? existingReq.admin_note,
        updated_at: new Date().toISOString(),
      })
      .eq("id", id)
      .select("*")
      .single();

    if (error || !updatedReq) {
      return NextResponse.json(
        { error: error?.message || "تعذر تحديث حالة الطلب." },
        { status: 500 }
      );
    }

    if (shouldReactivate && updatedReq.company_id) {
      const { error: compErr } = await admin
        .from("companies")
        .update({ status: "active" })
        .eq("id", updatedReq.company_id);

      if (compErr) {
        return NextResponse.json(
          { error: "تم تحديث الطلب ولكن تعذر إعادة تنشيط الشركة: " + compErr.message },
          { status: 500 }
        );
      }
    }

    // Non-blocking Web Push notification back to the submitting manager
    try {
      if (updatedReq.user_id) {
        await sendPushNotification(
          { userIds: [updatedReq.user_id] },
          {
            title: shouldReactivate
              ? "تمت إعادة تنشيط منشأتك ✓"
              : status === "completed"
              ? "تم تنفيذ طلبك من إدارة المنصة ✓"
              : "تم رفض طلبك من إدارة المنصة",
            body: shouldReactivate
              ? "تمت إعادة تنشيط حساب المنشأة وإغلاق الطلب بنجاح."
              : adminNote
              ? `${updatedReq.subject} — ${adminNote}`
              : updatedReq.subject,
            url: "/dashboard/settings",
            category: "hq_support_reviewed",
          }
        );
      }
    } catch {
      // Non-blocking
    }

    return NextResponse.json({
      ok: true,
      data: updatedReq,
      reactivated: shouldReactivate,
    });
  } catch (err: any) {
    console.error("HQ support requests PATCH error:", err);
    return NextResponse.json({ error: err?.message || "Server error" }, { status: 500 });
  }
}
