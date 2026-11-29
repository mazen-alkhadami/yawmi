import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { sendPushNotification } from "@/lib/push/sendPush";

export const dynamic = "force-dynamic";

function getRiyadhNowParts() {
  const now = new Date();
  const dateStr = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Riyadh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);

  const timeParts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Riyadh",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(now);

  const hour = Number(timeParts.find((p) => p.type === "hour")?.value || 0);
  const minute = Number(timeParts.find((p) => p.type === "minute")?.value || 0);
  const nowMinutes = hour * 60 + minute;

  // Week start (Sunday/Monday window: last 6 days)
  const riyadhDate = new Date(`${dateStr}T12:00:00Z`);
  const dayOfWeek = riyadhDate.getUTCDay(); // 0=Sun
  const weekStart = new Date(riyadhDate);
  weekStart.setUTCDate(riyadhDate.getUTCDate() - dayOfWeek);
  const weekStartStr = weekStart.toISOString().split("T")[0];

  return { dateStr, nowMinutes, weekStartStr, now };
}

function timeStringToMinutes(timeStr?: string | null): number | null {
  if (!timeStr) return null;
  const parts = timeStr.split(":");
  if (parts.length < 2) return null;
  const h = Number(parts[0]);
  const m = Number(parts[1]);
  if (Number.isNaN(h) || Number.isNaN(m)) return null;
  return h * 60 + m;
}

export async function GET(request: Request) {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret && process.env.NODE_ENV === "production") {
    return NextResponse.json({ error: "CRON_SECRET not configured" }, { status: 503 });
  }
  if (cronSecret) {
    const authHeader = request.headers.get("authorization");
    if (authHeader !== `Bearer ${cronSecret}`) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
  }

  const admin = createAdminClient();
  if (!admin) {
    return NextResponse.json({ ok: false, error: "Supabase admin client not configured" }, { status: 503 });
  }

  const { dateStr, nowMinutes, weekStartStr, now } = getRiyadhNowParts();
  const stats = {
    shiftStartReminders: 0,
    shiftEndReminders: 0,
    lateWarnings: 0,
    forgotCheckoutReminders: 0,
    weeklyLateAlerts: 0,
    pendingRequestReminders: 0,
    eodManagerSummaries: 0,
  };

  try {
    const [empsRes, shiftsRes, todayLogsRes, weekLateRes, approvedLeavesRes, pendingReqsRes, companiesRes] =
      await Promise.all([
        admin
          .from("profiles")
          .select("id, full_name, company_id, branch_id, shift_template_id")
          .eq("role", "employee")
          .eq("status", "active"),
        admin.from("shift_templates").select("id, shift1_start, shift1_end, shift2_end, is_dual_shift, grace_minutes"),
        admin
          .from("attendance_logs")
          .select("id, employee_id, company_id, status, check_in_at, check_out_at, late_minutes")
          .eq("shift_date", dateStr),
        admin
          .from("attendance_logs")
          .select("employee_id, late_minutes")
          .gte("shift_date", weekStartStr)
          .lte("shift_date", dateStr)
          .gt("late_minutes", 0),
        admin
          .from("requests")
          .select("employee_id, payload")
          .eq("type", "leave")
          .eq("status", "approved"),
        admin
          .from("requests")
          .select("id, company_id, created_at")
          .eq("direction", "outgoing")
          .eq("status", "pending"),
        admin.from("companies").select("id, name").eq("status", "active"),
      ]);

    const employees = empsRes.data || [];
    const shiftMap = new Map((shiftsRes.data || []).map((s: any) => [s.id, s]));
    const todayLogs = todayLogsRes.data || [];
    const todayLogByEmp = new Map(todayLogs.map((l: any) => [l.employee_id, l]));

    const approvedLeaveToday = new Set<string>();
    for (const lv of approvedLeavesRes.data || []) {
      const start = lv.payload?.start_date || lv.payload?.date;
      const end = lv.payload?.end_date || start;
      if (start && dateStr >= start && dateStr <= end) {
        approvedLeaveToday.add(lv.employee_id);
      }
    }

    const lateCountThisWeek = new Map<string, number>();
    for (const row of weekLateRes.data || []) {
      lateCountThisWeek.set(row.employee_id, (lateCountThisWeek.get(row.employee_id) || 0) + 1);
    }

    for (const emp of employees) {
      const shift = emp.shift_template_id ? shiftMap.get(emp.shift_template_id) : null;
      const startMins = timeStringToMinutes(shift?.shift1_start) ?? 9 * 60;
      const endMins =
        timeStringToMinutes(shift?.is_dual_shift && shift?.shift2_end ? shift.shift2_end : shift?.shift1_end) ??
        17 * 60;
      const graceMins = Number(shift?.grace_minutes ?? 15);
      const todayLog = todayLogByEmp.get(emp.id);

      // 1. 5 mins before shift start (window: [start - 6, start])
      if (!todayLog && nowMinutes >= startMins - 6 && nowMinutes <= startMins) {
        const res = await sendPushNotification(
          { userIds: [emp.id] },
          {
            title: "تذكير ببداية الدوام ⏰",
            body: "تبقّى دقائق على بداية ورديتك — لا تنسَ تسجيل الحضور عند الوصول.",
            url: "/app",
            dedupeKey: `shift_start:${dateStr}`,
            category: "shift_start",
          }
        );
        stats.shiftStartReminders += res.sent;
      }

      // 2. 5 mins before shift end (window: [end - 6, end])
      if (todayLog?.check_in_at && !todayLog?.check_out_at && nowMinutes >= endMins - 6 && nowMinutes <= endMins) {
        const res = await sendPushNotification(
          { userIds: [emp.id] },
          {
            title: "اقتراب نهاية الدوام 🏁",
            body: "تبقّى دقائق على نهاية ورديتك — تذكّر تسجيل الانصراف قبل المغادرة.",
            url: "/app",
            dedupeKey: `shift_end:${dateStr}`,
            category: "shift_end",
          }
        );
        stats.shiftEndReminders += res.sent;
      }

      // 3. Late check-in warning (past start + grace + 5 mins, no check-in, no approved leave)
      if (
        !todayLog &&
        !approvedLeaveToday.has(emp.id) &&
        nowMinutes >= startMins + graceMins + 5 &&
        nowMinutes < endMins
      ) {
        const res = await sendPushNotification(
          { userIds: [emp.id] },
          {
            title: "تنبيه تأخير عن الحضور ⚠️",
            body: "لم يتم تسجيل حضورك حتى الآن بعد انتهاء فترة السماح.",
            url: "/app",
            dedupeKey: `late_warn:${dateStr}`,
            category: "late_warn",
          }
        );
        stats.lateWarnings += res.sent;
      }

      // 4. Forgot check-out reminder (30+ mins after shift end, still checked in)
      if (todayLog?.check_in_at && !todayLog?.check_out_at && nowMinutes >= endMins + 30) {
        const res = await sendPushNotification(
          { userIds: [emp.id] },
          {
            title: "هل نسيت تسجيل الانصراف؟ 🔔",
            body: "ما زلت مسجلاً كحاضر بعد انتهاء موعد الوردية — يرجى تسجيل الانصراف.",
            url: "/app",
            dedupeKey: `forgot_checkout:${dateStr}`,
            category: "forgot_checkout",
          }
        );
        stats.forgotCheckoutReminders += res.sent;
      }

      // 5. Weekly late pattern smart alert (>= 2 late days this week)
      if ((lateCountThisWeek.get(emp.id) || 0) >= 2) {
        const res = await sendPushNotification(
          { userIds: [emp.id] },
          {
            title: "تنبيه نمط التأخير الأسبوعي 📊",
            body: "تم رصد تأخيرين أو أكثر هذا الأسبوع — ننصح بالحضور مبكراً لتفادي الخصم.",
            url: "/app",
            dedupeKey: `weekly_late:${weekStartStr}`,
            category: "weekly_late",
          }
        );
        stats.weeklyLateAlerts += res.sent;
      }
    }

    // 6. Pending requests > 24h reminder per company
    const cutoff24h = now.getTime() - 24 * 60 * 60 * 1000;
    const staleByCompany = new Map<string, number>();
    for (const req of pendingReqsRes.data || []) {
      if (req.company_id && new Date(req.created_at).getTime() <= cutoff24h) {
        staleByCompany.set(req.company_id, (staleByCompany.get(req.company_id) || 0) + 1);
      }
    }
    for (const [compId, count] of staleByCompany.entries()) {
      const res = await sendPushNotification(
        { companyId: compId, roles: ["company_manager", "company_admin", "branch_supervisor"] },
        {
          title: "طلبات معلقة منذ أكثر من 24 ساعة ⏳",
          body: `يوجد ${count} طلب/طلبات موظفين بانتظار المراجعة والاعتماد.`,
          url: "/dashboard/requests",
          dedupeKey: `pending_req_24h:${dateStr}:${compId}`,
          category: "pending_req_24h",
        }
      );
      stats.pendingRequestReminders += res.sent;
    }

    // 7. End-of-day quick manager summary (after 17:30 Riyadh time)
    if (nowMinutes >= 17 * 60 + 30) {
      for (const comp of companiesRes.data || []) {
        const compEmps = employees.filter((e: any) => e.company_id === comp.id);
        if (compEmps.length === 0) continue;
        const compLogs = todayLogs.filter((l: any) => l.company_id === comp.id);
        const presentCount = compLogs.filter((l: any) => l.status !== "absent" && l.check_in_at).length;
        const lateCount = compLogs.filter((l: any) => l.status !== "absent" && (l.late_minutes || 0) > 0).length;
        const absentCount = compLogs.filter((l: any) => l.status === "absent").length;
        const pct = Math.round((presentCount / compEmps.length) * 100);

        const res = await sendPushNotification(
          { companyId: comp.id, roles: ["company_manager", "company_admin"] },
          {
            title: `ملخص اليوم — ${comp.name} 📈`,
            body: `نسبة الحضور: ${pct}% (${presentCount}/${compEmps.length}) • تأخير: ${lateCount} • غياب: ${absentCount}`,
            url: "/dashboard/reports",
            dedupeKey: `eod_summary:${dateStr}:${comp.id}`,
            category: "eod_summary",
          }
        );
        stats.eodManagerSummaries += res.sent;
      }
    }

    return NextResponse.json({ ok: true, dateStr, stats });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || "Cron execution failed" }, { status: 500 });
  }
}
