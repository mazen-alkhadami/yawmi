import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { sendPushNotification } from "@/lib/push/sendPush";

export async function POST() {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const result = await sendPushNotification(
      { userIds: [user.id] },
      {
        title: "يَومي | Yawmi",
        body: "تم تفعيل إشعارات الجوال بنجاح! ستصلك التنبيهات الفورية هنا.",
        url: "/app",
        tag: "yawmi-test-push",
        category: "test",
      }
    );

    if (!result.configured) {
      return NextResponse.json(
        { ok: false, error: "VAPID keys are not configured on the server." },
        { status: 503 }
      );
    }

    return NextResponse.json({ ok: true, ...result });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || "Server error" }, { status: 500 });
  }
}
