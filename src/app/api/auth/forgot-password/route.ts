import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { sendYawmiEmail, SmtpNotConfiguredError } from "@/lib/email/sendYawmiEmail";

// Lightweight in-memory rate limiters (per email & per IP)
const emailCooldownMap = new Map<string, number>();
const ipRequestsMap = new Map<string, number[]>();

const COOLDOWN_MS = 60 * 1000;
const IP_WINDOW_MS = 15 * 60 * 1000;
const IP_MAX_REQUESTS = 8;

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const cleanEmail = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";

    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return NextResponse.json({ error: "يرجى إدخال بريد إلكتروني صحيح." }, { status: 400 });
    }

    const now = Date.now();
    const clientIp =
      request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      request.headers.get("x-real-ip") ||
      "unknown";

    const recentIpHits = (ipRequestsMap.get(clientIp) || []).filter((ts) => now - ts < IP_WINDOW_MS);
    if (recentIpHits.length >= IP_MAX_REQUESTS) {
      return NextResponse.json(
        { error: "تم تجاوز الحد المسموح من المحاولات. يرجى المحاولة بعد قليل." },
        { status: 429 }
      );
    }

    const lastEmailSent = emailCooldownMap.get(cleanEmail) || 0;
    if (now - lastEmailSent < COOLDOWN_MS) {
      return NextResponse.json(
        { error: "تم إرسال رابط استعادة كلمة المرور للتو. يرجى الانتظار دقيقة قبل المحاولة مجدداً." },
        { status: 429 }
      );
    }

    const supabaseAdmin = createAdminClient();
    if (!supabaseAdmin) {
      return NextResponse.json(
        { error: "مفتاح الخادم (SUPABASE_SERVICE_ROLE_KEY) غير مهيأ." },
        { status: 503 }
      );
    }

    const envUrl = process.env.NEXT_PUBLIC_SITE_URL?.trim();
    const originHeader = request.headers.get("origin")?.trim();
    const hostHeader = request.headers.get("x-forwarded-host") || request.headers.get("host");
    const protoHeader = request.headers.get("x-forwarded-proto") || "https";
    const baseUrl = (
      (envUrl && !envUrl.includes("localhost") ? envUrl : null) ||
      originHeader ||
      (hostHeader ? `${protoHeader}://${hostHeader}` : null) ||
      envUrl ||
      "https://yawmi.app"
    ).replace(/\/$/, "");

    const redirectTo = `${baseUrl}/reset-password`;

    const { data: linkData, error: linkError } = await supabaseAdmin.auth.admin.generateLink({
      type: "recovery",
      email: cleanEmail,
      options: { redirectTo },
    });

    emailCooldownMap.set(cleanEmail, now);
    ipRequestsMap.set(clientIp, [...recentIpHits, now]);

    if (linkError || (!linkData?.properties?.hashed_token && !linkData?.properties?.action_link)) {
      // Do not leak account existence to public callers if email is not registered
      if (linkError?.message?.toLowerCase().includes("not found")) {
        return NextResponse.json({ ok: true });
      }
      return NextResponse.json(
        { error: linkError?.message || "تعذر إنشاء رابط استعادة كلمة المرور." },
        { status: 400 }
      );
    }

    const directResetUrl = linkData.properties?.hashed_token
      ? `${baseUrl}/reset-password?token_hash=${encodeURIComponent(linkData.properties.hashed_token)}&type=recovery`
      : linkData.properties!.action_link;

    await sendYawmiEmail({
      to: cleanEmail,
      subject: "استعادة كلمة المرور — يَومي | Yawmi",
      title: "استعادة كلمة المرور",
      bodyHtml: `
        <p style="margin:0 0 12px 0;">مرحباً،</p>
        <p style="margin:0 0 12px 0;">
          تلقينا طلباً لاستعادة كلمة المرور الخاصة بحسابك في منصة <strong>يَومي</strong>. اضغط على الزر أدناه لتعيين كلمة مرور جديدة:
        </p>
        <p style="margin:0;font-size:12px;color:#64748b;">
          إذا لم تطلب ذلك، يمكنك تجاهل هذه الرسالة بأمان.
        </p>
      `,
      ctaText: "إعادة تعيين كلمة المرور",
      ctaUrl: directResetUrl,
    });

    return NextResponse.json({ ok: true });
  } catch (err: any) {
    console.error("Forgot password error:", err);
    const status = err instanceof SmtpNotConfiguredError ? 503 : 500;
    return NextResponse.json(
      { error: err?.message || "فشل إرسال رابط استعادة كلمة المرور." },
      { status }
    );
  }
}
