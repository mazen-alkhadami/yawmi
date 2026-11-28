"use client";

import React, { useEffect, useState } from "react";
import { Bell, BellOff, Loader2, Send, Smartphone, CheckCircle2, AlertCircle } from "lucide-react";

interface PushNotificationToggleProps {
  language?: "ar" | "en";
  accentColor?: string;
}

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function PushNotificationToggle({
  language = "ar",
  accentColor = "#4F46E5",
}: PushNotificationToggleProps) {
  const [supported, setSupported] = useState(true);
  const [permission, setPermission] = useState<NotificationPermission>("default");
  const [subscribed, setSubscribed] = useState(false);
  const [loading, setLoading] = useState(false);
  const [testing, setTesting] = useState(false);
  const [isIosBrowser, setIsIosBrowser] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;

    const ua = navigator.userAgent || "";
    const isIos = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    const isStandalone =
      window.matchMedia?.("(display-mode: standalone)").matches ||
      (navigator as any).standalone === true;
    setIsIosBrowser(isIos && !isStandalone);

    if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
      setSupported(false);
      return;
    }

    setPermission(Notification.permission);

    navigator.serviceWorker
      .register("/sw.js")
      .then((reg) => reg.pushManager.getSubscription())
      .then((sub) => {
        setSubscribed(!!sub && Notification.permission === "granted");
      })
      .catch(() => {
        // ignore SW check errors
      });
  }, []);

  const handleToggle = async () => {
    setFeedback(null);
    if (!supported) return;

    const vapidKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
    if (!subscribed && !vapidKey) {
      setFeedback({
        ok: false,
        text:
          language === "ar"
            ? "مفاتيح VAPID غير مضبوطة على الخادم بعد."
            : "VAPID public key is not configured yet.",
      });
      return;
    }

    setLoading(true);
    try {
      const reg = await navigator.serviceWorker.register("/sw.js");
      await navigator.serviceWorker.ready;

      if (subscribed) {
        const sub = await reg.pushManager.getSubscription();
        const endpoint = sub?.endpoint;
        if (sub) await sub.unsubscribe();
        await fetch("/api/push/subscribe", {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ endpoint }),
        });
        setSubscribed(false);
        setFeedback({
          ok: true,
          text: language === "ar" ? "تم إيقاف إشعارات الجوال" : "Push notifications disabled",
        });
      } else {
        const perm = await Notification.requestPermission();
        setPermission(perm);
        if (perm !== "granted") {
          setFeedback({
            ok: false,
            text:
              language === "ar"
                ? "تم رفض إذن الإشعارات من المتصفح."
                : "Notification permission was denied.",
          });
          return;
        }

        const sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(vapidKey!) as BufferSource,
        });

        const res = await fetch("/api/push/subscribe", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ subscription: sub.toJSON() }),
        });
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          throw new Error(data.error || "Failed to save subscription");
        }

        setSubscribed(true);
        setFeedback({
          ok: true,
          text: language === "ar" ? "تم تفعيل إشعارات الجوال بنجاح ✓" : "Push notifications enabled ✓",
        });
      }
    } catch (err: any) {
      setFeedback({
        ok: false,
        text: err?.message || (language === "ar" ? "تعذر تحديث الإشعارات" : "Failed to update notifications"),
      });
    } finally {
      setLoading(false);
    }
  };

  const handleSendTest = async () => {
    setTesting(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/push/test", { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.ok === false) {
        throw new Error(data.error || "Failed to send test push");
      }
      setFeedback({
        ok: true,
        text: language === "ar" ? "تم إرسال الإشعار التجريبي ✓" : "Test notification sent ✓",
      });
    } catch (err: any) {
      setFeedback({
        ok: false,
        text: err?.message || (language === "ar" ? "تعذر إرسال الإشعار التجريبي" : "Test push failed"),
      });
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm space-y-3 text-xs">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div
            className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 border"
            style={{
              backgroundColor: `${accentColor}15`,
              borderColor: `${accentColor}40`,
              color: accentColor,
            }}
          >
            {subscribed ? <Bell className="w-4 h-4" /> : <BellOff className="w-4 h-4" />}
          </div>
          <div className="min-w-0">
            <div className="font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <span>{language === "ar" ? "تفعيل إشعارات الجوال" : "Enable Push Notifications"}</span>
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                  subscribed
                    ? "bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300"
                    : permission === "denied"
                    ? "bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300"
                    : "bg-slate-100 dark:bg-slate-800 text-slate-500"
                }`}
              >
                {subscribed
                  ? language === "ar" ? "مفعّل" : "Active"
                  : permission === "denied"
                  ? language === "ar" ? "مرفوض" : "Denied"
                  : language === "ar" ? "متوقف" : "Off"}
              </span>
            </div>
            <p className="text-[11px] text-slate-400">
              {language === "ar"
                ? "تنبيهات الحضور والطلبات والتعميمات الفورية"
                : "Instant alerts for shifts, requests & broadcasts"}
            </p>
          </div>
        </div>

        <button
          type="button"
          disabled={!supported || loading || isIosBrowser}
          onClick={handleToggle}
          style={subscribed ? { backgroundColor: accentColor } : undefined}
          className={`px-3.5 py-2 rounded-xl font-bold text-xs transition shrink-0 flex items-center gap-1.5 disabled:opacity-50 ${
            subscribed
              ? "text-white shadow-sm"
              : "bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-100 hover:bg-slate-200 dark:hover:bg-slate-700"
          }`}
        >
          {loading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
          <span>
            {subscribed
              ? language === "ar" ? "إيقاف" : "Disable"
              : language === "ar" ? "تفعيل" : "Enable"}
          </span>
        </button>
      </div>

      {isIosBrowser && (
        <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-[11px] text-amber-800 dark:text-amber-200 flex items-center gap-2">
          <Smartphone className="w-4 h-4 shrink-0" />
          <span>
            {language === "ar"
              ? 'لتفعيل إشعارات iPhone: اضغط زر المشاركة ثم "إضافة إلى الشاشة الرئيسية".'
              : 'On iOS Safari, tap Share → "Add to Home Screen" first to enable notifications.'}
          </span>
        </div>
      )}

      {subscribed && (
        <div className="flex items-center justify-between pt-1 border-t border-slate-100 dark:border-slate-800">
          <span className="text-[11px] text-slate-400">
            {language === "ar" ? "جرب وصول الإشعارات لهذا الجهاز" : "Test delivery on this device"}
          </span>
          <button
            type="button"
            disabled={testing}
            onClick={handleSendTest}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold text-[11px] transition disabled:opacity-50"
          >
            {testing ? <Loader2 className="w-3 h-3 animate-spin" /> : <Send className="w-3 h-3" />}
            <span>{language === "ar" ? "إرسال إشعار تجريبي" : "Send Test"}</span>
          </button>
        </div>
      )}

      {feedback && (
        <div
          className={`p-2 rounded-xl text-[11px] font-bold flex items-center gap-1.5 ${
            feedback.ok
              ? "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300"
              : "bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300"
          }`}
        >
          {feedback.ok ? <CheckCircle2 className="w-3.5 h-3.5 shrink-0" /> : <AlertCircle className="w-3.5 h-3.5 shrink-0" />}
          <span>{feedback.text}</span>
        </div>
      )}
    </div>
  );
}
