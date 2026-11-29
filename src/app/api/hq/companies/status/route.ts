import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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
    const companyId = typeof body?.companyId === "string" ? body.companyId.trim() : "";
    const status = body?.status;

    if (!UUID_REGEX.test(companyId)) {
      return NextResponse.json({ error: "معرّف الشركة غير صالح." }, { status: 400 });
    }
    if (status !== "active" && status !== "suspended") {
      return NextResponse.json({ error: "حالة الشركة غير صالحة." }, { status: 400 });
    }

    const admin = createAdminClient();
    if (!admin) {
      return NextResponse.json({ error: "خطأ في تهيئة الخادم." }, { status: 503 });
    }

    const { data: updated, error } = await admin
      .from("companies")
      .update({ status })
      .eq("id", companyId)
      .select("*")
      .single();

    if (error || !updated) {
      return NextResponse.json(
        { error: error?.message || "تعذر تحديث حالة الشركة." },
        { status: 500 }
      );
    }

    return NextResponse.json({ ok: true, data: updated });
  } catch (err: any) {
    console.error("HQ company status error:", err);
    return NextResponse.json(
      { error: err?.message || "حدث خطأ أثناء تحديث حالة الشركة." },
      { status: 500 }
    );
  }
}
