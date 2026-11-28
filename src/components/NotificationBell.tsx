"use client";

import React, { useEffect, useState, useRef } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import {
  Bell,
  Users,
  FileCheck2,
  Clock,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";

interface NotificationBellProps {
  /** For company admin / supervisor dropdown mode */
  companyId?: string;
  /** Optional explicit unread count (used in trigger mode on /app) */
  unreadCount?: number;
  /** Optional click handler (if provided, renders as a trigger button without dropdown) */
  onClick?: () => void;
  lang?: "ar" | "en";
  title?: string;
}

export function NotificationBell({
  companyId,
  unreadCount,
  onClick,
  lang = "ar",
  title,
}: NotificationBellProps) {
  const supabase = createClient();
  const [open, setOpen] = useState(false);
  const [pendingEmployees, setPendingEmployees] = useState(0);
  const [pendingRequests, setPendingRequests] = useState(0);
  const [pendingOvertime, setPendingOvertime] = useState(0);

  const containerRef = useRef<HTMLDivElement>(null);
  const isTriggerMode = typeof onClick === "function";

  const fetchNotificationCounts = async () => {
    if (!companyId || isTriggerMode) return;
    try {
      const [empRes, reqRes, otRes] = await Promise.all([
        supabase
          .from("profiles")
          .select("id", { count: "exact", head: true })
          .eq("company_id", companyId)
          .eq("status", "pending"),
        supabase
          .from("requests")
          .select("id", { count: "exact", head: true })
          .eq("company_id", companyId)
          .eq("direction", "outgoing")
          .eq("status", "pending"),
        supabase
          .from("attendance_logs")
          .select("id", { count: "exact", head: true })
          .eq("company_id", companyId)
          .gt("overtime_minutes", 0)
          .eq("overtime_approved", false),
      ]);

      setPendingEmployees(empRes.count || 0);
      setPendingRequests(reqRes.count || 0);
      setPendingOvertime(otRes.count || 0);
    } catch (err) {
      console.error("Notifications fetch error:", err);
    }
  };

  useEffect(() => {
    if (isTriggerMode) return;
    fetchNotificationCounts();
    const interval = setInterval(fetchNotificationCounts, 30000);
    return () => clearInterval(interval);
  }, [companyId, isTriggerMode]);

  useEffect(() => {
    if (isTriggerMode) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [isTriggerMode]);

  const effectiveCount = isTriggerMode
    ? Math.max(0, unreadCount || 0)
    : pendingEmployees + pendingRequests + pendingOvertime;

  const badgeLabel = effectiveCount > 9 ? "9+" : String(effectiveCount);
  const Chevron = lang === "ar" ? ChevronLeft : ChevronRight;
  const labelTitle = title || (lang === "ar" ? "التنبيهات والإشعارات" : "Notifications");

  return (
    <div className="relative inline-block" ref={containerRef}>
      <button
        type="button"
        onClick={() => {
          if (isTriggerMode) {
            onClick();
          } else {
            setOpen((prev) => !prev);
          }
        }}
        className="relative flex items-center justify-center w-9 h-9 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors shadow-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
        title={labelTitle}
        aria-label={labelTitle}
      >
        <Bell className="w-4 h-4" />
        {effectiveCount > 0 && (
          <span className="absolute -top-1 -end-1 min-w-[17px] h-[17px] px-1 rounded-full bg-rose-500 text-white text-[10px] font-bold flex items-center justify-center leading-none shadow-sm">
            {badgeLabel}
          </span>
        )}
      </button>

      {!isTriggerMode && open && (
        <div className="absolute end-0 mt-2 w-72 sm:w-80 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl z-50 overflow-hidden font-cairo">
          <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between bg-slate-50/80 dark:bg-slate-950/50">
            <span className="text-xs font-extrabold text-slate-900 dark:text-white">
              {lang === "ar" ? "مركز التنبيهات" : "Notifications"}
            </span>
            <span className="text-[11px] font-bold text-slate-400">
              {effectiveCount > 0
                ? `${effectiveCount} ${lang === "ar" ? "بانتظار الإجراء" : "pending"}`
                : lang === "ar"
                ? "لا توجد تنبيهات"
                : "All caught up"}
            </span>
          </div>

          {effectiveCount === 0 ? (
            <div className="p-6 text-center text-xs text-slate-400 space-y-1.5">
              <CheckCircle2 className="w-6 h-6 text-emerald-500 mx-auto" />
              <p>{lang === "ar" ? "كل شيء محدّث ولا توجد مهام معلقة." : "No pending notifications."}</p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {pendingEmployees > 0 && (
                <Link
                  href="/dashboard/employees"
                  onClick={() => setOpen(false)}
                  className="p-3.5 flex items-center justify-between hover:bg-slate-50 dark:hover:bg-slate-800/60 transition"
                >
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-xl bg-amber-50 dark:bg-amber-950/60 text-amber-600 flex items-center justify-center">
                      <Users className="w-4 h-4" />
                    </div>
                    <div>
                      <span className="font-bold text-slate-800 dark:text-slate-100 block">
                        {lang === "ar" ? "طلبات انضمام موظفين" : "Pending Employee Approvals"}
                      </span>
                      <span className="text-[11px] text-slate-400">
                        {pendingEmployees} {lang === "ar" ? "بانتظار الاعتماد" : "awaiting review"}
                      </span>
                    </div>
                  </div>
                  <Chevron className="w-4 h-4 text-slate-400" />
                </Link>
              )}

              {pendingRequests > 0 && (
                <Link
                  href="/dashboard/requests"
                  onClick={() => setOpen(false)}
                  className="p-3.5 flex items-center justify-between hover:bg-slate-50 dark:hover:bg-slate-800/60 transition"
                >
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 flex items-center justify-center">
                      <FileCheck2 className="w-4 h-4" />
                    </div>
                    <div>
                      <span className="font-bold text-slate-800 dark:text-slate-100 block">
                        {lang === "ar" ? "طلبات إجازات واستئذان" : "Pending Staff Requests"}
                      </span>
                      <span className="text-[11px] text-slate-400">
                        {pendingRequests} {lang === "ar" ? "طلب معلق" : "pending requests"}
                      </span>
                    </div>
                  </div>
                  <Chevron className="w-4 h-4 text-slate-400" />
                </Link>
              )}

              {pendingOvertime > 0 && (
                <Link
                  href="/dashboard/requests"
                  onClick={() => setOpen(false)}
                  className="p-3.5 flex items-center justify-between hover:bg-slate-50 dark:hover:bg-slate-800/60 transition"
                >
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 flex items-center justify-center">
                      <Clock className="w-4 h-4" />
                    </div>
                    <div>
                      <span className="font-bold text-slate-800 dark:text-slate-100 block">
                        {lang === "ar" ? "ساعات إضافية للمراجعة" : "Overtime Logs to Review"}
                      </span>
                      <span className="text-[11px] text-slate-400">
                        {pendingOvertime} {lang === "ar" ? "سجل إضافي" : "pending logs"}
                      </span>
                    </div>
                  </div>
                  <Chevron className="w-4 h-4 text-slate-400" />
                </Link>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
