import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { normalizePricingConfig } from "@/lib/pricingConfig";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const admin = createAdminClient();
    if (!admin) {
      return NextResponse.json(
        { error: "Supabase admin client not configured" },
        { status: 503 }
      );
    }

    const { data, error } = await admin
      .from("platform_settings")
      .select(
        "id, support_whatsapp, support_email, bank_transfer_details, maintenance_mode, maintenance_message, global_announcement_active, global_announcement_title, global_announcement_body, global_announcement_severity, pricing_config, updated_at"
      )
      .order("updated_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    const safeData = data
      ? {
          ...data,
          pricing_config: normalizePricingConfig(data.pricing_config),
        }
      : {
          support_whatsapp: null,
          support_email: null,
          bank_transfer_details: null,
          maintenance_mode: false,
          maintenance_message: "نجري تحديثاً سريعاً لتحسين الأداء، نعود خلال دقائق.",
          global_announcement_active: false,
          global_announcement_title: null,
          global_announcement_body: null,
          global_announcement_severity: "info",
          pricing_config: normalizePricingConfig(null),
        };

    return NextResponse.json(
      { ok: true, data: safeData },
      {
        headers: {
          "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate",
          Pragma: "no-cache",
          Expires: "0",
        },
      }
    );
  } catch (err: any) {
    console.error("Platform config GET error:", err);
    return NextResponse.json(
      { error: err?.message || "Failed to load platform config" },
      { status: 500 }
    );
  }
}
