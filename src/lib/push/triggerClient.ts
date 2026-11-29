"use client";

export interface TriggerPushEventInput {
  event:
    | "request_reviewed"
    | "announcement_created"
    | "employee_transferred"
    | "request_submitted"
    | "plan_limit_warning"
    | "company_registered"
    | "onboarding_completed"
    | "upgrade_requested"
    | "hq_broadcast"
    | "maintenance_toggled"
    | "login_security_alert"
    | "upgrade_reviewed";
  title: string;
  body: string;
  url?: string;
  userIds?: string[];
  companyId?: string;
  roles?: string[];
  allUsers?: boolean;
}

/**
 * Non-blocking client helper to trigger instant Web Push events.
 * Swallows errors so primary UI operations never fail if push is unconfigured.
 */
export async function triggerPushEvent(input: TriggerPushEventInput): Promise<void> {
  try {
    await fetch("/api/push/trigger", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    });
  } catch {
    // Non-blocking
  }
}
