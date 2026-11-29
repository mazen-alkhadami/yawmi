import { NextResponse } from "next/server";
import nodemailer from "nodemailer";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

const ALLOWED_ROLES = new Set([
  "company_admin",
  "company_manager",
  "branch_supervisor",
  "supervisor",
  "super_admin",
]);

function buildBrandedResetEmailHtml(resetLink: string, employeeName?: string) {
  const greeting = employeeName ? `مرحباً ${employeeName}،` : "مرحباً،";
  return `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>إعادة تعيين كلمة المرور - يَومي | Yawmi</title>
</head>
<body style="margin:0;padding:0;background-color:#f1f5f9;font-family:'Segoe UI',Tahoma,Arial,sans-serif;direction:rtl;text-align:right;color:#0f172a;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background-color:#ffffff;border-radius:20px;overflow:hidden;border:1px solid #e2e8f0;box-shadow:0 10px 30px rgba(15,23,42,0.06);">
          <tr>
            <td style="background:linear-gradient(135deg,#4f46e5 0%,#059669 100%);padding:28px 32px;text-align:center;">
              <div style="font-size:26px;font-weight:800;color:#ffffff;letter-spacing:0.5px;">يَومي &nbsp;|&nbsp; Yawmi</div>
              <div style="font-size:13px;color:rgba(255,255,255,0.88);margin-top:6px;">نظام إدارة الحضور والانصراف الذكي</div>
            </td>
          </tr>
          <tr>
            <td style="padding:32px;">
              <h1 style="margin:0 0 12px 0;font-size:20px;font-weight:800;color:#0f172a;">إعادة تعيين كلمة المرور</h1>
              <p style="margin:0 0 14px 0;font-size:15px;line-height:1.7;color:#334155;">${greeting}</p>
              <p style="margin:0 0 24px 0;font-size:14px;line-height:1.8;color:#475569;">
                تلقينا طلباً لإعادة تعيين كلمة المرور الخاصة بحسابك في منصة <strong>يَومي</strong>. اضغط على الزر أدناه لاختيار كلمة مرور جديدة لحسابك:
              </p>
              <div style="text-align:center;margin:28px 0;">
                <a href="${resetLink}" target="_blank" rel="noopener noreferrer" style="display:inline-block;background-color:#4f46e5;color:#ffffff;text-decoration:none;font-weight:700;font-size:15px;padding:14px 32px;border-radius:12px;">
                  إعادة تعيين كلمة المرور
                </a>
              </div>
              <p style="margin:0 0 12px 0;font-size:12px;line-height:1.7;color:#64748b;">
                إذا لم تطلب إعادة تعيين كلمة المرور، يمكنك تجاهل هذه الرسالة بأمان ولن يتم إجراء أي تغيير على حسابك.
              </p>
              <div style="margin-top:20px;padding-top:16px;border-top:1px solid #e2e8f0;font-size:11px;color:#94a3b8;word-break:break-all;">
                إذا واجهت مشكلة في الزر، انسخ الرابط التالي والصقه في متصفحك:<br />
                <a href="${resetLink}" style="color:#4f46e5;">${resetLink}</a>
              </div>
            </td>
          </tr>
          <tr>
            <td style="background-color:#f8fafc;padding:18px 32px;text-align:center;font-size:12px;color:#64748b;border-top:1px solid #e2e8f0;">
              &copy; ${new Date().getFullYear()} يَومي (Yawmi). جميع الحقوق محفوظة.
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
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

    const smtpHost = process.env.SMTP_HOST;
    const smtpPort = Number(process.env.SMTP_PORT || 587);
    const smtpUser = process.env.SMTP_USER;
    const smtpPass = process.env.SMTP_PASS;
    const smtpFrom = process.env.SMTP_FROM || smtpUser;

    if (!smtpHost || !smtpUser || !smtpPass || !smtpFrom) {
      return NextResponse.json(
        {
          error:
            "لم يتم تهيئة إعدادات البريد الإلكتروني (SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_FROM) في متغيرات البيئة على Vercel.",
        },
        { status: 503 }
      );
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

    const transporter = nodemailer.createTransport({
      host: smtpHost,
      port: smtpPort,
      secure: smtpPort === 465,
      auth: {
        user: smtpUser,
        pass: smtpPass,
      },
    });

    await transporter.sendMail({
      from: smtpFrom,
      to: cleanEmail,
      subject: "إعادة تعيين كلمة المرور — يَومي | Yawmi",
      html: buildBrandedResetEmailHtml(linkData.properties.action_link, employeeName),
    });

    return NextResponse.json({ ok: true });
  } catch (err: any) {
    console.error("Send reset email error:", err);
    return NextResponse.json(
      { error: err?.message || "فشل إرسال رسالة استعادة كلمة المرور." },
      { status: 500 }
    );
  }
}
