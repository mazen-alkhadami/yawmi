"use client";

import React, { useEffect, useState } from "react";
import { Download, Share, PlusSquare, Smartphone, X } from "lucide-react";

const SESSION_DISMISS_KEY = "yawmi_pwa_install_modal_dismissed";

interface PwaInstallModalProps {
  onDismissOrComplete: () => void;
}

export function PwaInstallModal({ onDismissOrComplete }: PwaInstallModalProps) {
  const [visible, setVisible] = useState(false);
  const [isIos, setIsIos] = useState(false);
  const [deferredPrompt, setDeferredPrompt] = useState<any>(null);
  const [installing, setInstalling] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;

    const isStandalone =
      window.matchMedia?.("(display-mode: standalone)").matches ||
      (window.navigator as any).standalone === true;

    if (isStandalone || sessionStorage.getItem(SESSION_DISMISS_KEY) === "1") {
      onDismissOrComplete();
      return;
    }

    const ua = navigator.userAgent || "";
    const iosDetected =
      /iPad|iPhone|iPod/.test(ua) ||
      (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    setIsIos(iosDetected);

    const handleBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e);
      setVisible(true);
    };

    window.addEventListener("beforeinstallprompt", handleBeforeInstall);

    // On iOS Safari (no beforeinstallprompt), show instructions immediately
    if (iosDetected) {
      setVisible(true);
      return () => {
        window.removeEventListener("beforeinstallprompt", handleBeforeInstall);
      };
    }

    // If beforeinstallprompt does not fire shortly (e.g. already installed or unsupported browser),
    // proceed immediately to PermissionsOnboardingModal.
    let promptFired = false;
    const onPrompt = (e: Event) => {
      promptFired = true;
      handleBeforeInstall(e);
    };
    window.removeEventListener("beforeinstallprompt", handleBeforeInstall);
    window.addEventListener("beforeinstallprompt", onPrompt);

    const fallbackTimer = setTimeout(() => {
      if (!promptFired) {
        onDismissOrComplete();
      }
    }, 1200);

    return () => {
      clearTimeout(fallbackTimer);
      window.removeEventListener("beforeinstallprompt", onPrompt);
    };
  }, [onDismissOrComplete]);

  const handleDismiss = () => {
    if (typeof window !== "undefined") {
      sessionStorage.setItem(SESSION_DISMISS_KEY, "1");
    }
    setVisible(false);
    onDismissOrComplete();
  };

  const handleInstallClick = async () => {
    if (!deferredPrompt) return;
    setInstalling(true);
    try {
      deferredPrompt.prompt();
      await deferredPrompt.userChoice;
    } catch {
      // ignore
    } finally {
      setInstalling(false);
      handleDismiss();
    }
  };

  if (!visible) return null;

  return (
    <div
      dir="rtl"
      className="fixed inset-0 z-[90] bg-slate-950/65 backdrop-blur-sm flex items-end sm:items-center justify-center p-3 sm:p-4 font-cairo"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl shadow-2xl p-6 space-y-4 animate-fade-in-up">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
              <Smartphone className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                تثبيت تطبيق يَومي على جهازك
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                لوصول أسرع وتنبيهات فورية بدون متصفح
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleDismiss}
            className="p-1.5 rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
            aria-label="إغلاق"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {isIos ? (
          <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-3 text-xs text-slate-700 dark:text-slate-200">
            <div className="flex items-center gap-2.5">
              <span className="w-6 h-6 rounded-full bg-indigo-600 text-white font-bold flex items-center justify-center shrink-0 text-[11px]">
                1
              </span>
              <span className="flex items-center gap-1.5 font-semibold">
                <span>اضغط على زر المشاركة</span>
                <Share className="w-4 h-4 text-indigo-600 dark:text-indigo-400 inline" />
                <span>أسفل الشاشة.</span>
              </span>
            </div>
            <div className="flex items-center gap-2.5">
              <span className="w-6 h-6 rounded-full bg-indigo-600 text-white font-bold flex items-center justify-center shrink-0 text-[11px]">
                2
              </span>
              <span className="flex items-center gap-1.5 font-semibold">
                <span>اختر</span>
                <PlusSquare className="w-4 h-4 text-indigo-600 dark:text-indigo-400 inline" />
                <strong>&quot;إضافة إلى الشاشة الرئيسية&quot;</strong>
              </span>
            </div>
          </div>
        ) : (
          <button
            type="button"
            disabled={installing}
            onClick={handleInstallClick}
            className="w-full py-3 px-4 rounded-2xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-bold flex items-center justify-center gap-2 shadow-md transition disabled:opacity-60"
          >
            <Download className="w-4 h-4" />
            <span>{installing ? "جاري التثبيت..." : "تثبيت التطبيق الآن"}</span>
          </button>
        )}

        <button
          type="button"
          onClick={handleDismiss}
          className="w-full py-2.5 rounded-xl text-xs font-bold text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
        >
          لاحقاً
        </button>
      </div>
    </div>
  );
}
