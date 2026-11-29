import { NextResponse } from "next/server";
import crypto from "crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { sendYawmiEmail, SmtpNotConfiguredError } from "@/lib/email/sendYawmiEmail";

const COOLDOWN_SECONDS = 60;
const EXPIRY_MINUTES = 10;

function hashOtp(email: string, otp: string): string {
  return crypto.createHash("sha256").update(`${email}:${otp}:yawmi_otp`).digest("hex");
}

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const cleanEmail = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";

    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return NextResponse.json({ error: "يرجى إدخال بريد إلكتروني صحيح." }, { status: 400 });
    }

    const supabaseAdmin = createAdminClient();
    if (!supabaseAdmin) {
      return NextResponse.json(
        { error: "مفتاح الخادم (SUPABASE_SERVICE_ROLE_KEY) غير مهيأ." },
        { status: 503 }
      );
    }

    // Check 60s resend cooldown
    const { data: existing } = await supabaseAdmin
      .from("email_verifications")
      .select("last_sent_at")
      .eq("email", cleanEmail)
      .maybeSingle();

    if (existing?.last_sent_at) {
      const elapsedSec = (Date.now() - new Date(existing.last_sent_at).getTime()) / 1000;
      if (elapsedSec < COOLDOWN_SECONDS) {
        const waitSec = Math.ceil(COOLDOWN_SECONDS - elapsedSec);
        return NextResponse.json(
          { error: `يرجى الانتظار ${waitSec} ثانية قبل إعادة إرسال رمز التحقق.`, waitSeconds: waitSec },
          { status: 429 }
        );
      }
    }

    const otp = String(crypto.randomInt(100000, 1000000));
    const otpHash = hashOtp(cleanEmail, otp);
    const nowIso = new Date().toISOString();
    const expiresIso = new Date(Date.now() + EXPIRY_MINUTES * 60 * 1000).toISOString();

    const { error: upsertErr } = await supabaseAdmin
      .from("email_verifications")
      .upsert(
        {
          email: cleanEmail,
          otp_hash: otpHash,
          expires_at: expiresIso,
          last_sent_at: nowIso,
          verified_at: null,
        },
        { onConflict: "email" }
      );

    if (upsertErr) {
      throw upsertErr;
    }

    await sendYawmiEmail({
      to: cleanEmail,
      subject: "رمز التحقق من بريدك الإلكتروني - يَومي",
      title: "رمز التحقق من بريدك الإلكتروني",
      bodyHtml: `
        <p style="margin:0 0 12px 0;">مرحباً،</p>
        <p style="margin:0 0 8px 0;">
          استخدم الرمز المكوّن من 6 أرقام أدناه لتوثيق بريدك الإلكتروني وإتمام طلب الانضمام في منصة <strong>يَومي</strong>. الرمز صالح لمدة <strong>10 دقائق</strong>:
        </p>
      `,
      otpCode: otp,
    });

    return NextResponse.json({ ok: true, cooldownSeconds: COOLDOWN_SECONDS });
  } catch (err: any) {
    console.error("Send email OTP error:", err);
    const status = err instanceof SmtpNotConfiguredError ? 503 : 500;
    return NextResponse.json(
      { error: err?.message || "فشل إرسال رمز التحقق." },
      { status }
    );
  }
}
