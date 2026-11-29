"use client";

import React, { useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import {
  checkBiometricSupport,
  getQuickUnlockSettings,
  hashPin,
  registerBiometricCredential,
  saveQuickUnlockSettings,
  verifyBiometricCredential,
  verifyPin,
} from "@/lib/attendance/quick-unlock";
import { Lock, Fingerprint, ShieldCheck, KeyRound, Delete, Loader2, CheckCircle2, X } from "lucide-react";

const INACTIVITY_LIMIT_MS = 15 * 60 * 1000; // 15 minutes

type ModalMode = "closed" | "setup" | "bio_offer" | "unlock" | "settings";

export function SecurityLockModal() {
  const supabase = createClient();
  const [userId, setUserId] = useState<string | null>(null);
  const [userLabel, setUserLabel] = useState<string>("Yawmi User");
  const [pinHash, setPinHash] = useState<string | null>(null);
  const [bioSupported, setBioSupported] = useState(false);
  const [bioEnabled, setBioEnabled] = useState(false);

  const [mode, setMode] = useState<ModalMode>("closed");
  const [newPin, setNewPin] = useState("");
  const [confirmPin, setConfirmPin] = useState("");
  const [setupError, setSetupError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [enteredPin, setEnteredPin] = useState("");
  const [unlockError, setUnlockError] = useState<string | null>(null);
  const [bioBusy, setBioBusy] = useState(false);

  const lastActivityWriteRef = useRef<number>(0);

  // Load user & PIN status on mount
  useEffect(() => {
    let active = true;
    (async () => {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user || !active) return;

      setUserId(user.id);
      const supported = await checkBiometricSupport();
      if (!active) return;
      setBioSupported(supported);

      const quick = getQuickUnlockSettings(user.id);
      setBioEnabled(quick.biometricEnabled);

      const { data: prof } = await supabase
        .from("profiles")
        .select("full_name, security_pin_hash")
        .eq("id", user.id)
        .maybeSingle();

      if (!active) return;
      if (prof?.full_name) setUserLabel(prof.full_name);

      const dbHash = prof?.security_pin_hash || null;
      const localHash = localStorage.getItem(`yawmi_sec_pin_${user.id}`);
      const effectiveHash = dbHash || localHash;

      if (dbHash && dbHash !== localHash) {
        localStorage.setItem(`yawmi_sec_pin_${user.id}`, dbHash);
      }

      setPinHash(effectiveHash);

      if (!effectiveHash) {
        setMode("setup");
      } else {
        const lastActKey = `yawmi_last_activity_${user.id}`;
        const storedAct = Number(localStorage.getItem(lastActKey) || 0);
        if (storedAct > 0 && Date.now() - storedAct >= INACTIVITY_LIMIT_MS) {
          setMode("unlock");
        } else if (!storedAct) {
          localStorage.setItem(lastActKey, String(Date.now()));
        }
      }
    })();

    return () => {
      active = false;
    };
  }, []);

  // Track user activity & enforce 15-minute auto-lock
  useEffect(() => {
    if (!userId || !pinHash) return;
    const lastActKey = `yawmi_last_activity_${userId}`;

    const recordActivity = () => {
      if (mode === "unlock" || mode === "setup") return;
      const now = Date.now();
      if (now - lastActivityWriteRef.current > 5000) {
        lastActivityWriteRef.current = now;
        localStorage.setItem(lastActKey, String(now));
      }
    };

    const checkLockTimeout = () => {
      if (mode === "unlock" || mode === "setup") return;
      const last = Number(localStorage.getItem(lastActKey) || Date.now());
      if (Date.now() - last >= INACTIVITY_LIMIT_MS) {
        setEnteredPin("");
        setUnlockError(null);
        setMode("unlock");
      }
    };

    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        checkLockTimeout();
      }
    };

    const handleOpenSettings = () => {
      setSetupError(null);
      setNewPin("");
      setConfirmPin("");
      setMode("settings");
    };

    window.addEventListener("mousedown", recordActivity, { passive: true });
    window.addEventListener("keydown", recordActivity, { passive: true });
    window.addEventListener("touchstart", recordActivity, { passive: true });
    window.addEventListener("scroll", recordActivity, { passive: true });
    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("yawmi-open-security-settings", handleOpenSettings);

    const interval = setInterval(checkLockTimeout, 30000);

    return () => {
      window.removeEventListener("mousedown", recordActivity);
      window.removeEventListener("keydown", recordActivity);
      window.removeEventListener("touchstart", recordActivity);
      window.removeEventListener("scroll", recordActivity);
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("yawmi-open-security-settings", handleOpenSettings);
      clearInterval(interval);
    };
  }, [userId, pinHash, mode]);

  const handleSavePin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userId) return;
    setSetupError(null);

    if (!/^\d{4}$/.test(newPin)) {
      setSetupError("يجب أن يتكون رمز الأمان من 4 أرقام فقط.");
      return;
    }
    if (newPin !== confirmPin) {
      setSetupError("رمزا الأمان غير متطابقين.");
      return;
    }

    setSaving(true);
    try {
      const nextHash = await hashPin(newPin, userId);
      const { error } = await supabase
        .from("profiles")
        .update({ security_pin_hash: nextHash })
        .eq("id", userId);

      if (error) {
        console.warn("Could not persist security_pin_hash to profiles:", error.message);
      }

      localStorage.setItem(`yawmi_sec_pin_${userId}`, nextHash);
      localStorage.setItem(`yawmi_last_activity_${userId}`, String(Date.now()));
      setPinHash(nextHash);
      setNewPin("");
      setConfirmPin("");

      if (bioSupported && !bioEnabled && mode === "setup") {
        setMode("bio_offer");
      } else {
        setMode("closed");
      }
    } finally {
      setSaving(false);
    }
  };

  const handleEnableBiometrics = async () => {
    if (!userId) return;
    setBioBusy(true);
    setSetupError(null);
    try {
      const res = await registerBiometricCredential(userId, userLabel);
      if (res.ok) {
        setBioEnabled(true);
        if (mode === "bio_offer") {
          setMode("closed");
        }
      } else {
        setSetupError(
          res.error === "unsupported"
            ? "جهازك أو متصفحك لا يدعم البصمة الحيوية."
            : "تم إلغاء تفعيل البصمة الحيوية. يمكنك تفعيلها لاحقاً من الإعدادات."
        );
      }
    } finally {
      setBioBusy(false);
    }
  };

  const handleDisableBiometrics = () => {
    if (!userId) return;
    saveQuickUnlockSettings(userId, {
      biometricEnabled: false,
      biometricCredentialId: null,
    });
    setBioEnabled(false);
  };

  const handleKeypadDigit = async (digit: string) => {
    if (!userId || !pinHash || enteredPin.length >= 4) return;
    const nextPin = enteredPin + digit;
    setEnteredPin(nextPin);
    setUnlockError(null);

    if (nextPin.length === 4) {
      const ok = await verifyPin(nextPin, userId, pinHash);
      if (ok) {
        localStorage.setItem(`yawmi_last_activity_${userId}`, String(Date.now()));
        setEnteredPin("");
        setUnlockError(null);
        setMode("closed");
      } else {
        setUnlockError("رمز الأمان غير صحيح. حاول مجدداً.");
        setTimeout(() => setEnteredPin(""), 450);
      }
    }
  };

  const handleBiometricUnlock = async () => {
    if (!userId) return;
    setBioBusy(true);
    setUnlockError(null);
    try {
      const res = await verifyBiometricCredential(userId);
      if (res.ok) {
        localStorage.setItem(`yawmi_last_activity_${userId}`, String(Date.now()));
        setEnteredPin("");
        setMode("closed");
      } else {
        setUnlockError("تعذر التحقق بالبصمة الحيوية. يرجى إدخال رمز الأمان المكوّن من 4 أرقام.");
      }
    } finally {
      setBioBusy(false);
    }
  };

  if (mode === "closed") return null;

  return (
    <div
      className="fixed inset-0 z-[120] bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-4 font-cairo"
      dir="rtl"
    >
      <div className="w-full max-w-sm rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl p-6 space-y-5 relative">
        {mode === "settings" && (
          <button
            type="button"
            onClick={() => setMode("closed")}
            className="absolute top-4 left-4 p-1.5 rounded-full text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
            aria-label="إغلاق"
          >
            <X className="w-4 h-4" />
          </button>
        )}

        {(mode === "setup" || mode === "settings") && (
          <form onSubmit={handleSavePin} className="space-y-4">
            <div className="text-center space-y-2">
              <div className="w-12 h-12 rounded-2xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center mx-auto">
                <KeyRound className="w-6 h-6" />
              </div>
              <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">
                {mode === "setup" ? "إعداد رمز الأمان الإلزامي" : "إعدادات الأمان والقفل السريع"}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                {mode === "setup"
                  ? "لحماية حسابك، يرجى تعيين رمز أمان مكوّن من 4 أرقام. يُطلب الرمز عند القفل التلقائي بعد 15 دقيقة من عدم النشاط."
                  : "يمكنك تحديث رمز الأمان المكوّن من 4 أرقام أو إدارة فتح القفل بالبصمة الحيوية."}
              </p>
            </div>

            {setupError && (
              <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-xs font-semibold text-rose-700 dark:text-rose-300 text-center">
                {setupError}
              </div>
            )}

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  رمز الأمان (4 أرقام)
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  pattern="\d{4}"
                  maxLength={4}
                  required
                  value={newPin}
                  onChange={(e) => setNewPin(e.target.value.replace(/\D/g, "").slice(0, 4))}
                  placeholder="••••"
                  className="w-full text-center tracking-[0.6em] font-mono text-lg py-2.5 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  تأكيد رمز الأمان
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  pattern="\d{4}"
                  maxLength={4}
                  required
                  value={confirmPin}
                  onChange={(e) => setConfirmPin(e.target.value.replace(/\D/g, "").slice(0, 4))}
                  placeholder="••••"
                  className="w-full text-center tracking-[0.6em] font-mono text-lg py-2.5 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={saving}
              className="w-full py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-bold transition shadow-sm flex items-center justify-center gap-2 disabled:opacity-50"
            >
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />}
              <span>{mode === "setup" ? "حفظ وتفعيل رمز الأمان" : "تحديث رمز الأمان"}</span>
            </button>

            {mode === "settings" && bioSupported && (
              <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-200">
                  <Fingerprint className="w-4 h-4 text-emerald-600" />
                  <span>البصمة الحيوية (Face ID / Fingerprint)</span>
                </div>
                {bioEnabled ? (
                  <button
                    type="button"
                    onClick={handleDisableBiometrics}
                    className="px-3 py-1.5 rounded-lg text-[11px] font-bold bg-rose-50 text-rose-600 border border-rose-200 hover:bg-rose-100 transition"
                  >
                    تعطيل
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={bioBusy}
                    onClick={handleEnableBiometrics}
                    className="px-3 py-1.5 rounded-lg text-[11px] font-bold bg-emerald-600 text-white hover:bg-emerald-700 transition disabled:opacity-50"
                  >
                    {bioBusy ? "جاري التفعيل..." : "تفعيل"}
                  </button>
                )}
              </div>
            )}
          </form>
        )}

        {mode === "bio_offer" && (
          <div className="space-y-4 text-center">
            <div className="w-14 h-14 rounded-2xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mx-auto">
              <Fingerprint className="w-8 h-8" />
            </div>
            <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">
              تفعيل البصمة الحيوية
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              تم حفظ رمز الأمان بنجاح <CheckCircle2 className="w-3.5 h-3.5 inline text-emerald-500" />
              <br />
              هل ترغب بتفعيل <strong>Face ID / بصمة الإصبع</strong> لفتح القفل بسرعة؟
            </p>

            {setupError && (
              <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 text-xs text-amber-700 dark:text-amber-300">
                {setupError}
              </div>
            )}

            <div className="space-y-2">
              <button
                type="button"
                disabled={bioBusy}
                onClick={handleEnableBiometrics}
                className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold transition flex items-center justify-center gap-2 disabled:opacity-50"
              >
                {bioBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Fingerprint className="w-4 h-4" />}
                <span>تفعيل البصمة الحيوية الآن</span>
              </button>
              <button
                type="button"
                onClick={() => setMode("closed")}
                className="w-full py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-xs font-bold hover:bg-slate-200 dark:hover:bg-slate-700 transition"
              >
                تخطي الآن
              </button>
            </div>
          </div>
        )}

        {mode === "unlock" && (
          <div className="space-y-4">
            <div className="text-center space-y-1.5">
              <div className="w-12 h-12 rounded-2xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center mx-auto">
                <Lock className="w-6 h-6" />
              </div>
              <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
                تم قفل الجلسة تلقائياً
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                أدخل رمز الأمان المكوّن من 4 أرقام للمتابعة
              </p>
            </div>

            {/* 4-dot PIN indicator */}
            <div className="flex items-center justify-center gap-3 py-1">
              {[0, 1, 2, 3].map((idx) => (
                <div
                  key={idx}
                  className={`w-3.5 h-3.5 rounded-full border-2 transition ${
                    idx < enteredPin.length
                      ? "bg-indigo-600 border-indigo-600 scale-110"
                      : "border-slate-300 dark:border-slate-600"
                  }`}
                />
              ))}
            </div>

            {unlockError && (
              <p className="text-center text-xs font-bold text-rose-600 dark:text-rose-400">
                {unlockError}
              </p>
            )}

            {/* Numeric Keypad */}
            <div className="grid grid-cols-3 gap-2.5 max-w-[240px] mx-auto" dir="ltr">
              {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => handleKeypadDigit(d)}
                  className="h-12 rounded-2xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-lg font-bold text-slate-900 dark:text-white transition active:scale-95"
                >
                  {d}
                </button>
              ))}
              <div />
              <button
                type="button"
                onClick={() => handleKeypadDigit("0")}
                className="h-12 rounded-2xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-lg font-bold text-slate-900 dark:text-white transition active:scale-95"
              >
                0
              </button>
              <button
                type="button"
                onClick={() => {
                  setEnteredPin((p) => p.slice(0, -1));
                  setUnlockError(null);
                }}
                className="h-12 rounded-2xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 flex items-center justify-center transition active:scale-95"
                aria-label="حذف"
              >
                <Delete className="w-5 h-5" />
              </button>
            </div>

            {bioEnabled && bioSupported && (
              <button
                type="button"
                disabled={bioBusy}
                onClick={handleBiometricUnlock}
                className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition flex items-center justify-center gap-2 disabled:opacity-50"
              >
                {bioBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Fingerprint className="w-4 h-4" />}
                <span>فتح بالبصمة الحيوية (Face ID / Fingerprint)</span>
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
