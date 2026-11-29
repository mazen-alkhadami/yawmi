import * as webpush from "web-push";
import { createAdminClient } from "@/lib/supabase/admin";

export interface SendPushTarget {
  userIds?: string[];
  companyId?: string;
  roles?: string[];
  superAdminsOnly?: boolean;
  allUsers?: boolean;
}

export interface SendPushPayload {
  title: string;
  body: string;
  url?: string;
  tag?: string;
  dedupeKey?: string;
  category?: string;
}

export interface SendPushResult {
  sent: number;
  skipped: number;
  removed: number;
  configured: boolean;
}

let vapidConfigured = false;

function ensureVapidConfigured(): boolean {
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  const subject = process.env.VAPID_SUBJECT || "mailto:support@yawmi.app";

  if (!publicKey || !privateKey) {
    return false;
  }
  if (!vapidConfigured) {
    webpush.setVapidDetails(subject, publicKey, privateKey);
    vapidConfigured = true;
  }
  return true;
}

export async function sendPushNotification(
  target: SendPushTarget,
  payload: SendPushPayload
): Promise<SendPushResult> {
  if (!ensureVapidConfigured()) {
    return { sent: 0, skipped: 0, removed: 0, configured: false };
  }

  const admin = createAdminClient();
  if (!admin) {
    return { sent: 0, skipped: 0, removed: 0, configured: false };
  }

  let query = admin.from("push_subscriptions").select("*");

  if (target.userIds && target.userIds.length > 0) {
    query = query.in("user_id", target.userIds);
    if (target.companyId) {
      query = query.eq("company_id", target.companyId);
    }
  } else if (target.superAdminsOnly) {
    query = query.eq("role", "super_admin");
  } else if (target.companyId) {
    query = query.eq("company_id", target.companyId);
    if (target.roles && target.roles.length > 0) {
      query = query.in("role", target.roles);
    }
  } else if (target.allUsers) {
    if (target.roles && target.roles.length > 0) {
      query = query.in("role", target.roles);
    }
  } else {
    return { sent: 0, skipped: 0, removed: 0, configured: true };
  }

  const { data: subscriptions, error } = await query;
  if (error || !subscriptions || subscriptions.length === 0) {
    return { sent: 0, skipped: 0, removed: 0, configured: true };
  }

  let sent = 0;
  let skipped = 0;
  let removed = 0;

  // Optional anti-spam dedupe per user when dedupeKey is provided
  const dedupedUsers = new Set<string>();
  if (payload.dedupeKey) {
    const userIdsToCheck = Array.from(new Set(subscriptions.map((s) => s.user_id)));
    const keys = userIdsToCheck.map((uid) => `${payload.dedupeKey}:${uid}`);
    const { data: existingLogs } = await admin
      .from("push_notification_logs")
      .select("user_id")
      .in("dedupe_key", keys);

    if (existingLogs) {
      for (const row of existingLogs) {
        dedupedUsers.add(row.user_id);
      }
    }
  }

  const notificationBody = JSON.stringify({
    title: payload.title,
    body: payload.body,
    url: payload.url || "/app",
    tag: payload.tag || payload.category || "yawmi-notification",
  });

  const newlyNotifiedUsers = new Set<string>();

  await Promise.all(
    subscriptions.map(async (sub) => {
      if (payload.dedupeKey && dedupedUsers.has(sub.user_id)) {
        skipped += 1;
        return;
      }

      try {
        await webpush.sendNotification(
          {
            endpoint: sub.endpoint,
            keys: {
              p256dh: sub.p256dh,
              auth: sub.auth,
            },
          },
          notificationBody
        );
        sent += 1;
        newlyNotifiedUsers.add(sub.user_id);
      } catch (err: any) {
        const statusCode = err?.statusCode;
        if (statusCode === 404 || statusCode === 410) {
          removed += 1;
          await admin.from("push_subscriptions").delete().eq("id", sub.id);
        }
      }
    })
  );

  if (payload.dedupeKey && newlyNotifiedUsers.size > 0) {
    const logRows = Array.from(newlyNotifiedUsers).map((uid) => ({
      user_id: uid,
      dedupe_key: `${payload.dedupeKey}:${uid}`,
      category: payload.category || "automated",
    }));
    await admin.from("push_notification_logs").upsert(logRows, { onConflict: "dedupe_key" });
  }

  return { sent, skipped, removed, configured: true };
}

export async function sendPushToUsers(
  userIds: string[],
  payload: SendPushPayload
): Promise<SendPushResult> {
  if (!userIds || userIds.length === 0) {
    return { sent: 0, skipped: 0, removed: 0, configured: true };
  }
  return sendPushNotification({ userIds }, payload);
}
