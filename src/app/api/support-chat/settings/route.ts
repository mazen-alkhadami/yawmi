import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

const NO_CACHE = {
  "Cache-Control": "no-store, no-cache, must-revalidate",
  Pragma: "no-cache",
};

export async function GET() {
  try {
    const admin = createAdminClient();
    if (!admin) {
      return NextResponse.json({ error: "Server configuration error" }, { status: 503 });
    }

    const { data, error } = await admin
      .from("support_settings")
      .select("*")
      .eq("id", 1)
      .maybeSingle();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json(
      {
        ok: true,
        settings: data || {
          id: 1,
          work_hours_per_day: 7,
          response_time_label: "متوسط الرد خلال 7 ساعات باليوم",
          auto_reply_text:
            "مرحباً بك في دعم يومي، تم استلام رسالتك وسيتم الرد عليك في أقرب وقت.",
          is_active: true,
        },
      },
      { headers: NO_CACHE }
    );
  } catch (err: any) {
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
      return NextResponse.json({ error: "صلاحية مخصصة لمدير النظام فقط." }, { status: 403 });
    }

    const body = await request.json().catch(() => ({}));
    const workHours = Math.min(24, Math.max(1, Math.round(Number(body?.work_hours_per_day) || 7)));
    const responseLabel =
      typeof body?.response_time_label === "string" && body.response_time_label.trim()
        ? body.response_time_label.trim()
        : `متوسط الرد خلال ${workHours} ساعات باليوم`;
    const autoReplyText =
      typeof body?.auto_reply_text === "string" ? body.auto_reply_text.trim() : "";
    const isActive = body?.is_active !== undefined ? Boolean(body.is_active) : true;

    const admin = createAdminClient();
    if (!admin) {
      return NextResponse.json({ error: "Server configuration error" }, { status: 503 });
    }

    const { data, error } = await admin
      .from("support_settings")
      .upsert(
        {
          id: 1,
          work_hours_per_day: workHours,
          response_time_label: responseLabel,
          auto_reply_text: autoReplyText || null,
          is_active: isActive,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "id" }
      )
      .select("*")
      .single();

    if (error || !data) {
      return NextResponse.json(
        { error: error?.message || "تعذر حفظ إعدادات الدعم." },
        { status: 500 }
      );
    }

    return NextResponse.json({ ok: true, settings: data });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || "Server error" }, { status: 500 });
  }
}
