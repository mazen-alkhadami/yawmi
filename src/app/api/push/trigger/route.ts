import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { sendPushNotification } from "@/lib/push/sendPush";

const MANAGER_ROLES = new Set(["company_admin", "company_manager", "branch_supervisor", "supervisor"]);

export async function POST(request: Request) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { data: profile } = await supabase
      .from("profiles")
      .select("company_id, role")
      .eq("id", user.id)
      .maybeSingle();

    if (!profile) {
      return NextResponse.json({ error: "Profile not found" }, { status: 403 });
    }

    const body = await request.json();
    const { event, title, body: msgBody, url, userIds, companyId, roles, allUsers } = body || {};

    if (!event || !title || !msgBody) {
      return NextResponse.json({ error: "Missing required push payload" }, { status: 400 });
    }

    // Strict role & company authorization per event type
    if (event === "hq_broadcast" || event === "maintenance_toggled") {
      if (profile.role !== "super_admin") {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
      const res = await sendPushNotification(
        allUsers
          ? { allUsers: true, roles }
          : companyId
          ? { companyId, roles }
          : { superAdminsOnly: true },
        { title, body: msgBody, url: url || "/dashboard", category: event }
      );
      return NextResponse.json({ ok: true, ...res });
    }

    if (event === "login_security_alert") {
      const res = await sendPushNotification(
        { userIds: [user.id] },
        { title, body: msgBody, url: url || "/app", category: event }
      );
      return NextResponse.json({ ok: true, ...res });
    }

    if (event === "company_registered" || event === "onboarding_completed" || event === "upgrade_requested") {
      // Any authenticated user triggering their own company registration/onboarding/upgrade notifies super_admin
      const res = await sendPushNotification(
        { superAdminsOnly: true },
        { title, body: msgBody, url: url || "/hq", category: event }
      );
      return NextResponse.json({ ok: true, ...res });
    }

    if (event === "request_submitted") {
      if (!profile.company_id) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
      const res = await sendPushNotification(
        {
          companyId: profile.company_id,
          roles: ["company_admin", "company_manager", "branch_supervisor", "supervisor"],
        },
        { title, body: msgBody, url: url || "/dashboard/requests", category: event }
      );
      return NextResponse.json({ ok: true, ...res });
    }

    if (
      event === "request_reviewed" ||
      event === "announcement_created" ||
      event === "employee_transferred" ||
      event === "plan_limit_warning" ||
      event === "upgrade_reviewed"
    ) {
      if (!MANAGER_ROLES.has(profile.role) && profile.role !== "super_admin") {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
      const scopedCompanyId = profile.role === "super_admin" ? companyId : profile.company_id;
      const res = await sendPushNotification(
        userIds && Array.isArray(userIds) && userIds.length > 0
          ? { userIds, companyId: profile.role === "super_admin" ? undefined : scopedCompanyId }
          : { companyId: scopedCompanyId, roles: roles || ["employee"] },
        { title, body: msgBody, url: url || "/app", category: event }
      );
      return NextResponse.json({ ok: true, ...res });
    }

    return NextResponse.json({ error: "Unsupported event" }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || "Server error" }, { status: 500 });
  }
}
