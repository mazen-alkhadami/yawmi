import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { sendYawmiEmail, SmtpNotConfiguredError } from "@/lib/email/sendYawmiEmail";

const ALLOWED_ROLES = new Set([
  "company_admin",
  "company_manager",
  "branch_supervisor",
  "supervisor",
  "super_admin",
]);

export async function POST(request: Request) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { data: callerProfile } = await supabase
      .from("profiles")
      .select("role, company_id")
      .eq("id", user.id)
      .maybeSingle();

    if (!callerProfile || !ALLOWED_ROLES.has(callerProfile.role)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const body = await request.json().catch(() => ({}));
    const employeeId = typeof body?.employeeId === "string" ? body.employeeId.trim() : "";
    let targetEmail = typeof body?.employeeEmail === "string" ? body.employeeEmail.trim().toLowerCase() : "";
    let employeeName = typeof body?.employeeName === "string" ? body.employeeName.trim() : "";
    let companyName = typeof body?.companyName === "string" ? body.companyName.trim() : "";

    const supabaseAdmin = createAdminClient();
    if (!supabaseAdmin) {
      return NextResponse.json({ error: "مفتاح الخادم غير مهيأ." }, { status: 503 });
    }

    if (!employeeId) {
      return NextResponse.json({ error: "معرّف الموظف مطلوب." }, { status: 400 });
    }

    const { data: empProf } = await supabaseAdmin
      .from("profiles")
      .select("full_name, email, company_id")
      .eq("id", employeeId)
      .maybeSingle();

    if (!empProf) {
      return NextResponse.json({ error: "الموظف غير موجود." }, { status: 404 });
    }

    // Strict tenant isolation
    if (
      callerProfile.role !== "super_admin" &&
      empProf.company_id !== callerProfile.company_id
    ) {
      return NextResponse.json({ error: "غير مصرح لك بمراسلة موظف خارج شركتك." }, { status: 403 });
    }

    if (empProf.full_name && !employeeName) employeeName = empProf.full_name;
    if (empProf.email && !targetEmail) targetEmail = empProf.email.trim().toLowerCase();

    if (!targetEmail) {
      const { data: authUserRes } = await supabaseAdmin.auth.admin.getUserById(employeeId);
      if (authUserRes?.user?.email) {
        targetEmail = authUserRes.user.email.trim().toLowerCase();
      }
    }
    if (!companyName && empProf.company_id) {
      const { data: comp } = await supabaseAdmin
        .from("companies")
        .select("name")
        .eq("id", empProf.company_id)
        .maybeSingle();
      if (comp?.name) companyName = comp.name;
    }

    if (!targetEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(targetEmail)) {
      return NextResponse.json({ ok: false, skipped: true, reason: "No valid email found" });
    }

    const origin =
      request.headers.get("origin") ||
      process.env.NEXT_PUBLIC_SITE_URL ||
      "https://yawmi.app";
    const loginUrl = `${origin.replace(/\/$/, "")}/login`;
    const greeting = employeeName ? `مرحباً ${employeeName}،` : "مرحباً،";
    const companyText = companyName ? `في شركة <strong>${companyName}</strong>` : "في منصة <strong>يَومي</strong>";

    await sendYawmiEmail({
      to: targetEmail,
      subject: "تم تفعيل حسابك في يَومي | Yawmi",
      title: "تمت الموافقة على انضمامك بنجاح!",
      bodyHtml: `
        <p style="margin:0 0 12px 0;">${greeting}</p>
        <p style="margin:0 0 12px 0;">
          يسعدنا إبلاغك بأن الإدارة قد قامت باعتماد وتفعيل حسابك ${companyText}. يمكنك الآن تسجيل الدخول للبدء بتسجيل حضورك وانصرافك ومتابعة وردياتك وطلباتك بكل سهولة.
        </p>
      `,
      ctaText: "تسجيل الدخول إلى يَومي",
      ctaUrl: loginUrl,
    });

    return NextResponse.json({ ok: true });
  } catch (err: any) {
    console.error("Send approval email error:", err);
    const status = err instanceof SmtpNotConfiguredError ? 503 : 500;
    return NextResponse.json({ error: err?.message || "Failed to send approval email" }, { status });
  }
}
