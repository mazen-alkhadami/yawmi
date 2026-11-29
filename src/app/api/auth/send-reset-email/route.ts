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
      return NextResponse.json({ error: "غير مصرح لك بالوصول." }, { status: 401 });
    }

    const { data: callerProfile } = await supabase
      .from("profiles")
      .select("role, company_id")
      .eq("id", user.id)
      .maybeSingle();

    if (!callerProfile || !ALLOWED_ROLES.has(callerProfile.role)) {
      return NextResponse.json({ error: "هذه الصلاحية مخصصة للمدراء والمشرفين فقط." }, { status: 403 });
    }

    const body = await request.json().catch(() => ({}));
    const cleanEmail = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
    const employeeName = typeof body?.employeeName === "string" ? body.employeeName.trim() : undefined;

    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return NextResponse.json({ error: "البريد الإلكتروني غير صالح." }, { status: 400 });
    }

    const supabaseAdmin = createAdminClient();
    if (!supabaseAdmin) {
      return NextResponse.json(
        { error: "مفتاح الخادم (SUPABASE_SERVICE_ROLE_KEY) غير مهيأ." },
        { status: 503 }
      );
    }

    const origin =
      request.headers.get("origin") ||
      process.env.NEXT_PUBLIC_SITE_URL ||
      "https://yawmi.app";
    const redirectTo = `${origin.replace(/\/$/, "")}/reset-password`;

    const { data: linkData, error: linkError } = await supabaseAdmin.auth.admin.generateLink({
      type: "recovery",
      email: cleanEmail,
      options: { redirectTo },
    });

    if (linkError || !linkData?.properties?.action_link) {
      return NextResponse.json(
        {
          error:
            linkError?.message ||
            "تعذر إنشاء رابط استعادة كلمة المرور لهذا البريد الإلكتروني.",
        },
        { status: 400 }
      );
    }

    const greeting = employeeName ? `مرحباً ${employeeName}،` : "مرحباً،";
    await sendYawmiEmail({
      to: cleanEmail,
      subject: "إعادة تعيين كلمة المرور — يَومي | Yawmi",
      title: "إعادة تعيين كلمة المرور",
      bodyHtml: `
        <p style="margin:0 0 12px 0;">${greeting}</p>
        <p style="margin:0 0 12px 0;">
          تلقينا طلباً لإعادة تعيين كلمة المرور الخاصة بحسابك في منصة <strong>يَومي</strong>. اضغط على الزر أدناه لاختيار كلمة مرور جديدة لحسابك:
        </p>
        <p style="margin:0;font-size:12px;color:#64748b;">
          إذا لم تطلب إعادة تعيين كلمة المرور، يمكنك تجاهل هذه الرسالة بأمان ولن يتم إجراء أي تغيير على حسابك.
        </p>
      `,
      ctaText: "إعادة تعيين كلمة المرور",
      ctaUrl: linkData.properties.action_link,
    });

    return NextResponse.json({ ok: true });
  } catch (err: any) {
    console.error("Send reset email error:", err);
    const status = err instanceof SmtpNotConfiguredError ? 503 : 500;
    return NextResponse.json(
      { error: err?.message || "فشل إرسال رسالة استعادة كلمة المرور." },
      { status }
    );
  }
}
