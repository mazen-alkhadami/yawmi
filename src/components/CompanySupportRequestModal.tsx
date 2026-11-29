"use client";

import React, { useState } from "react";
import { X, Send, Loader2, CheckCircle2, AlertCircle, LifeBuoy } from "lucide-react";

export type SupportRequestType = "reactivation" | "profile_change" | "plan_exception" | "other";

interface CompanySupportRequestModalProps {
  isOpen: boolean;
  onClose: () => void;
  defaultType?: SupportRequestType;
  defaultSubject?: string;
  onSubmitted?: () => void;
}

export function CompanySupportRequestModal({
  isOpen,
  onClose,
  defaultType = "profile_change",
  defaultSubject = "",
  onSubmitted,
}: CompanySupportRequestModalProps) {
  const [requestType, setRequestType] = useState<SupportRequestType>(defaultType);
  const [subject, setSubject] = useState(defaultSubject);
  const [details, setDetails] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setFeedback(null);

    try {
      const res = await fetch("/api/hq/support-requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          request_type: requestType,
          subject: subject.trim(),
          details: details.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.error || "تعذر إرسال الطلب لإدارة المنصة.");
      }
      setFeedback({ ok: true, text: "تم إرسال طلبك لإدارة المنصة بنجاح ✓" });
      setDetails("");
      onSubmitted?.();
      setTimeout(() => {
        setFeedback(null);
        onClose();
      }, 1200);
    } catch (err: any) {
      setFeedback({ ok: false, text: err?.message || "حدث خطأ أثناء إرسال الطلب." });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      dir="rtl"
      className="fixed inset-0 z-[120] bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4 font-cairo"
      role="dialog"
      aria-modal="true"
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-md rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl p-6 space-y-4 animate-fade-in-up"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-2xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
              <LifeBuoy className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                تقديم طلب لإدارة المنصة
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                لطلبات تعديل البيانات أو الاستثناءات أو الدعم الإداري
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {feedback && (
          <div
            className={`p-3 rounded-xl border text-xs font-bold flex items-center gap-2 ${
              feedback.ok
                ? "bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 text-emerald-700 dark:text-emerald-300"
                : "bg-rose-50 dark:bg-rose-950/50 border-rose-200 text-rose-700 dark:text-rose-300"
            }`}
          >
            {feedback.ok ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertCircle className="w-4 h-4 shrink-0" />}
            <span>{feedback.text}</span>
          </div>
        )}

        <div className="space-y-3 text-xs">
          <div>
            <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
              نوع الطلب
            </label>
            <select
              value={requestType}
              onChange={(e) => setRequestType(e.target.value as SupportRequestType)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-bold"
            >
              <option value="profile_change">تعديل بيانات المنشأة / تصحيح خطأ إملائي</option>
              <option value="plan_exception">طلب استثناء أو زيادة مؤقتة خارج الباقة</option>
              <option value="reactivation">طلب إعادة تنشيط المنشأة</option>
              <option value="other">طلب دعم إداري آخر</option>
            </select>
          </div>

          <div>
            <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
              عنوان الطلب <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              required
              minLength={3}
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="مثال: تصحيح السجل التجاري أو طلب استثناء فرع إضافي"
              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
            />
          </div>

          <div>
            <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
              التفاصيل <span className="text-red-500">*</span>
            </label>
            <textarea
              required
              minLength={5}
              rows={3}
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              placeholder="اشرح التعديل أو الاستثناء المطلوب بوضوح..."
              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
            />
          </div>
        </div>

        <div className="flex items-center gap-2 pt-1">
          <button
            type="submit"
            disabled={submitting}
            className="flex-1 py-2.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 transition disabled:opacity-50"
          >
            {submitting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
            <span>إرسال الطلب</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="py-2.5 px-4 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-xs font-bold hover:bg-slate-200 transition"
          >
            إغلاق
          </button>
        </div>
      </form>
    </div>
  );
}
