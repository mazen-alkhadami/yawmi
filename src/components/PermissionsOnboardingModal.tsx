"use client";

import React, { useEffect, useState } from "react";
import { MapPin, Bell, CheckCircle2, Loader2, X, ShieldCheck, AlertTriangle } from "lucide-react";
import { isPushSubscribed, subscribeToPush } from "@/lib/push/subscribeClient";

interface PermissionsOnboardingModalProps {
  ready: boolean;
}

export function PermissionsOnboardingModal({ ready }: PermissionsOnboardingModalProps) {
  const [visible, setVisible] = useState(false);
  const [dismissedInVisit, setDismissedInVisit] = useState(false);
  const [geoGranted, setGeoGranted] = useState(false);
  const [pushGranted, setPushGranted] = useState(false);
  const [notifPermission, setNotifPermission] = useState<NotificationPermission | "unsupported">("default");
  const [geoLoading, setGeoLoading] = useState(false);
  const [pushLoading, setPushLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!ready || dismissedInVisit || typeof window === "undefined") return;

    let active = true;
    const checkPermissions = async () => {
      let isGeoOk = false;
      try {
        if ("permissions" in navigator && navigator.permissions?.query) {
          const status = await navigator.permissions.query({ name: "geolocation" as PermissionName });
          isGeoOk = status.state === "granted";
        }
      } catch {
        isGeoOk = false;
      }

      const perm: NotificationPermission | "unsupported" =
        typeof Notification !== "undefined" ? Notification.permission : "unsupported";
      const subscribed = perm === "granted" ? await isPushSubscribed() : false;
      const isPushOk = perm === "granted" && subscribed;

      if (!active) return;
      setGeoGranted(isGeoOk);
      setNotifPermission(perm);
      setPushGranted(isPushOk);

      if (!isPushOk || !isGeoOk) {
        setVisible(true);
      }
    };

    checkPermissions();
    return () => {
      active = false;
    };
  }, [ready, dismissedInVisit]);

  useEffect(() => {
    if (visible && geoGranted && pushGranted) {
      const timer = setTimeout(() => setVisible(false), 600);
      return () => clearTimeout(timer);
    }
  }, [visible, geoGranted, pushGranted]);

  const handleSkip = () => {
    setDismissedInVisit(true);
    setVisible(false);
  };

  const handleEnableLocation = () => {
    if (!navigator.geolocation) {
      setErrorMsg("المتصفح لا يدعم تحديد الموقع الجغرافي.");
      return;
    }
    setGeoLoading(true);
    setErrorMsg(null);
    navigator.geolocation.getCurrentPosition(
      () => {
        setGeoGranted(true);
        setGeoLoading(false);
      },
      (err) => {
        setErrorMsg(err.message || "تعذر تفعيل الموقع الجغرافي.");
        setGeoLoading(false);
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const handleEnablePush = async () => {
    setPushLoading(true);
    setErrorMsg(null);
    try {
      await subscribeToPush();
      const perm = typeof Notification !== "undefined" ? Notification.permission : "default";
      setNotifPermission(perm);
      setPushGranted(perm === "granted");
    } catch (err: any) {
      const perm = typeof Notification !== "undefined" ? Notification.permission : "default";
      setNotifPermission(perm);
      if (perm !== "denied") {
        setErrorMsg(err?.message || "تعذر تفعيل الإشعارات الفورية.");
      }
    } finally {
      setPushLoading(false);
    }
  };

  if (!visible) return null;

  return (
    <div
      dir="rtl"
      className="fixed inset-0 z-[85] bg-slate-950/65 backdrop-blur-sm flex items-end sm:items-center justify-center p-3 sm:p-4 font-cairo"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl shadow-2xl p-6 space-y-4 animate-fade-in-up">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                خطوة أخيرة لتجربة كاملة
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                فعّل الأذونات الأساسية للعمل بسلاسة
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleSkip}
            className="p-1.5 rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
            aria-label="إغلاق"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {errorMsg && (
          <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-[11px] font-bold text-rose-700 dark:text-rose-300">
            {errorMsg}
          </div>
        )}

        <div className="space-y-3 text-xs">
          {/* Location Row */}
          <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
                <MapPin className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="font-bold text-slate-900 dark:text-white">تفعيل الموقع الجغرافي</div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  لتسجيل الحضور والانصراف بدقة
                </div>
              </div>
            </div>

            {geoGranted ? (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 font-bold shrink-0">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>مفعّل</span>
              </span>
            ) : (
              <button
                type="button"
                disabled={geoLoading}
                onClick={handleEnableLocation}
                className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold shrink-0 flex items-center gap-1.5 transition disabled:opacity-60"
              >
                {geoLoading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>تفعيل</span>
              </button>
            )}
          </div>

          {/* Push Notifications Row */}
          <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-2.5">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                  <Bell className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="font-bold text-slate-900 dark:text-white">تفعيل الإشعارات الفورية</div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    لتنبيهات الدوام، الطلبات، والتحديثات
                  </div>
                </div>
              </div>

              {pushGranted ? (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 font-bold shrink-0">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>مفعّل</span>
                </span>
              ) : notifPermission === "denied" ? (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 font-bold shrink-0">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  <span>محظور</span>
                </span>
              ) : notifPermission === "unsupported" ? (
                <span className="text-[11px] font-bold text-slate-400 shrink-0">غير مدعوم</span>
              ) : (
                <button
                  type="button"
                  disabled={pushLoading}
                  onClick={handleEnablePush}
                  className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold shrink-0 flex items-center gap-1.5 transition disabled:opacity-60"
                >
                  {pushLoading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>تفعيل الإشعارات</span>
                </button>
              )}
            </div>

            {notifPermission === "denied" && !pushGranted && (
              <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/70 text-[11px] font-semibold text-amber-800 dark:text-amber-200 leading-relaxed">
                الإشعارات محظورة من المتصفح أو الجهاز. يرجى السماح بالإشعارات من إعدادات المتصفح أو التطبيق ثم إعادة تحميل الصفحة.
              </div>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={handleSkip}
          className="w-full py-2.5 rounded-xl text-xs font-bold text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
        >
          تخطي
        </button>
      </div>
    </div>
  );
}
