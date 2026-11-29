import { NextResponse } from "next/server";
import crypto from "crypto";
import { createAdminClient } from "@/lib/supabase/admin";

function hashOtp(email: string, otp: string): string {
  return crypto.createHash("sha256").update(`${email}:${otp}:yawmi_otp`).digest("hex");
}

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const cleanEmail = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
    const otp = typeof body?.otp === "string" ? body.otp.trim() : "";

    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return NextResponse.json({ error: "البريد الإلكتروني غير صالح." }, { status: 400 });
    }
    if (!/^\d{6}$/.test(otp)) {
      return NextResponse.json({ error: "يرجى إدخال رمز تحقق صحيح مكوّن من 6 أرقام." }, { status: 400 });
    }

    const supabaseAdmin = createAdminClient();
    if (!supabaseAdmin) {
      return NextResponse.json(
        { error: "مفتاح الخادم (SUPABASE_SERVICE_ROLE_KEY) غير مهيأ." },
        { status: 503 }
      );
    }

    const { data: row, error } = await supabaseAdmin
      .from("email_verifications")
      .select("otp_hash, expires_at")
      .eq("email", cleanEmail)
      .maybeSingle();

    if (error || !row) {
      return NextResponse.json(
        { error: "لم يتم إرسال رمز تحقق لهذا البريد الإلكتروني بعد." },
        { status: 400 }
      );
    }

    if (new Date(row.expires_at).getTime() < Date.now()) {
      return NextResponse.json(
        { error: "انتهت صلاحية رمز التحقق. يرجى طلب رمز جديد." },
        { status: 400 }
      );
    }

    const expectedHash = hashOtp(cleanEmail, otp);
    if (row.otp_hash !== expectedHash) {
      return NextResponse.json(
        { error: "رمز التحقق غير صحيح." },
        { status: 400 }
      );
    }

    await supabaseAdmin
      .from("email_verifications")
      .update({ verified_at: new Date().toISOString() })
      .eq("email", cleanEmail);

    return NextResponse.json({ ok: true, verified: true });
  } catch (err: any) {
    console.error("Verify email OTP error:", err);
    return NextResponse.json(
      { error: err?.message || "فشل التحقق من الرمز." },
      { status: 500 }
    );
  }
}
