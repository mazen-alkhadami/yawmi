"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { useLanguage } from "@/contexts/LanguageContext";
import { YawmiLogo } from "@/components/yawmi-logo";
import { LanguageToggle } from "@/components/language-toggle";
import { ThemeToggle } from "@/components/theme-toggle";
import { CountryCodeSelect } from "@/components/country-code-select";
import { mapErrorMessage } from "@/lib/utils/error-mapping";
import {
  KeyRound,
  User,
  CreditCard,
  Globe2,
  Briefcase,
  Phone,
  Mail,
  Lock,
  AlertCircle,
  CheckCircle2,
  Loader2,
  ArrowRight,
  ArrowLeft,
  Clock,
  MailCheck,
} from "lucide-react";

export default function JoinCompanyPage() {
  const router = useRouter();
  const { t, dir, language } = useLanguage();
  const supabase = createClient();

  const [inviteCode, setInviteCode] = useState("");
  const [fullName, setFullName] = useState("");
  const [nationalId, setNationalId] = useState("");
  const [nationality, setNationality] = useState("");
  const [jobTitle, setJobTitle] = useState("");
  const [countryCode, setCountryCode] = useState("+966");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [agreedToTerms, setAgreedToTerms] = useState(false);

  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [pendingApproval, setPendingApproval] = useState(false);
  const [emailConfirmationNotice, setEmailConfirmationNotice] = useState(false);

  // Pre-registration Email OTP State
  const [otpCode, setOtpCode] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [otpVerified, setOtpVerified] = useState(false);
  const [sendingOtp, setSendingOtp] = useState(false);
  const [verifyingOtp, setVerifyingOtp] = useState(false);
  const [otpCooldown, setOtpCooldown] = useState(0);
  const [otpFeedback, setOtpFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    if (otpCooldown <= 0) return;
    const timer = setInterval(() => {
      setOtpCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [otpCooldown]);

  const handleSendEmailOtp = async () => {
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setOtpFeedback({ ok: false, text: "يرجى إدخال بريد إلكتروني صحيح أولاً." });
      return;
    }
    setSendingOtp(true);
    setOtpFeedback(null);
    try {
      const res = await fetch("/api/auth/send-email-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: cleanEmail }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (typeof data?.waitSeconds === "number") {
          setOtpCooldown(data.waitSeconds);
        }
        throw new Error(data?.error || "فشل إرسال كود التحقق.");
      }
      setOtpSent(true);
      setOtpCooldown(data?.cooldownSeconds || 60);
      setOtpFeedback({
        ok: true,
        text: "تم إرسال رمز التحقق المكوّن من 6 أرقام إلى بريدك الإلكتروني.",
      });
    } catch (err: any) {
      setOtpFeedback({ ok: false, text: err?.message || "فشل إرسال كود التحقق." });
    } finally {
      setSendingOtp(false);
    }
  };

  const handleVerifyEmailOtp = async () => {
    const cleanEmail = email.trim().toLowerCase();
    const cleanOtp = otpCode.trim();
    if (!/^\d{6}$/.test(cleanOtp)) {
      setOtpFeedback({ ok: false, text: "يرجى إدخال رمز تحقق صحيح مكوّن من 6 أرقام." });
      return;
    }
    setVerifyingOtp(true);
    setOtpFeedback(null);
    try {
      const res = await fetch("/api/auth/verify-email-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: cleanEmail, otp: cleanOtp }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.error || "رمز التحقق غير صحيح.");
      }
      setOtpVerified(true);
      setOtpFeedback({ ok: true, text: "تم توثيق البريد الإلكتروني بنجاح." });
    } catch (err: any) {
      setOtpFeedback({ ok: false, text: err?.message || "فشل التحقق من الرمز." });
    } finally {
      setVerifyingOtp(false);
    }
  };

  const ArrowIcon = dir === "rtl" ? ArrowLeft : ArrowRight;

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!agreedToTerms || !otpVerified) return;

    setErrorMsg(null);
    setLoading(true);

    try {
      const cleanPhone = phone.trim().replace(/^0+/, "");
      const fullPhone = `${countryCode}${cleanPhone}`;

      // 1. Sign up user via Supabase Auth
      const { data: authData, error: authError } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: {
          data: {
            company_invite_code: inviteCode.trim().toUpperCase(),
            full_name: fullName.trim(),
            national_id: nationalId.trim(),
            nationality: nationality.trim(),
            job_title: jobTitle.trim(),
            phone: fullPhone,
          },
        },
      });

      if (authError || !authData.user) {
        throw new Error(authError?.message || "Failed to create user account.");
      }

      // 2. Check if active session exists immediately
      if (authData.session) {
        const { error: rpcError } = await supabase.rpc("join_company_by_code", {
          p_invite_code: inviteCode.trim().toUpperCase(),
          p_full_name: fullName.trim(),
          p_national_id: nationalId.trim(),
          p_nationality: nationality.trim(),
          p_job_title: jobTitle.trim(),
          p_phone: fullPhone,
        });

        if (rpcError) {
          throw new Error(rpcError.message || "Failed to join company.");
        }

        setPendingApproval(true);
      } else {
        // Email confirmation is required
        setEmailConfirmationNotice(true);
      }
    } catch (err: any) {
      console.error("Join error:", err);
      setErrorMsg(mapErrorMessage(err, language));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col justify-between bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 selection:bg-indigo-500 selection:text-white">
      {/* Header */}
      <header className="w-full max-w-7xl mx-auto px-4 sm:px-6 py-4 flex items-center justify-between">
        <Link href="/" className="transition hover:opacity-90">
          <YawmiLogo size="md" />
        </Link>
        <div className="flex items-center gap-2">
          <LanguageToggle />
          <ThemeToggle />
        </div>
      </header>

      {/* Main Container */}
      <main className="flex-1 flex items-center justify-center px-4 py-8">
        <div className="w-full max-w-xl bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700/80 p-6 sm:p-8 shadow-xl shadow-slate-900/5">
          {pendingApproval ? (
            /* Pending Approval Screen */
            <div className="text-center py-6 space-y-4">
              <div className="w-16 h-16 rounded-2xl bg-amber-50 dark:bg-amber-950/70 text-amber-600 dark:text-amber-400 flex items-center justify-center mx-auto border border-amber-200 dark:border-amber-800 shadow-sm">
                <Clock className="w-8 h-8" />
              </div>
              <h2 className="text-2xl font-bold text-slate-900 dark:text-white font-cairo">
                {t("join_success_title")}
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed max-w-md mx-auto">
                {t("join_success_desc")}
              </p>
              <div className="pt-4">
                <Link
                  href="/login"
                  className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl font-bold text-sm bg-indigo-600 hover:bg-indigo-700 text-white shadow-md shadow-indigo-600/20 transition-all w-full"
                >
                  <span>{t("back_to_login")}</span>
                  <ArrowIcon className="w-4 h-4" />
                </Link>
              </div>
            </div>
          ) : emailConfirmationNotice ? (
            /* Email Confirmation Required Screen */
            <div className="text-center py-6 space-y-4">
              <div className="w-16 h-16 rounded-2xl bg-indigo-50 dark:bg-indigo-950/70 text-indigo-600 dark:text-indigo-400 flex items-center justify-center mx-auto border border-indigo-200 dark:border-indigo-800 shadow-sm">
                <MailCheck className="w-8 h-8" />
              </div>
              <h2 className="text-2xl font-bold text-slate-900 dark:text-white font-cairo">
                تأكيد البريد الإلكتروني
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed max-w-md mx-auto">
                {t("email_confirm_required")}
              </p>
              <div className="pt-4">
                <Link
                  href="/login"
                  className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl font-bold text-sm bg-indigo-600 hover:bg-indigo-700 text-white shadow-md shadow-indigo-600/20 transition-all w-full"
                >
                  <span>{t("login_button")}</span>
                  <ArrowIcon className="w-4 h-4" />
                </Link>
              </div>
            </div>
          ) : (
            /* Join Form */
            <>
              <div className="text-center mb-6">
                <h1 className="text-2xl font-bold text-slate-900 dark:text-white font-cairo">
                  {t("join_title")}
                </h1>
                <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
                  {t("join_subtitle")}
                </p>
              </div>

              {errorMsg && (
                <div className="mb-6 p-3.5 rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-300 text-xs sm:text-sm flex items-start gap-2.5">
                  <AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0" />
                  <span>{errorMsg}</span>
                </div>
              )}

              <form onSubmit={handleJoin} className="space-y-4">
                {/* Invite Code */}
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    {t("invite_code_label")} <span className="text-red-500">*</span>
                  </label>
                  <div className="relative">
                    <input
                      type="text"
                      required
                      maxLength={10}
                      value={inviteCode}
                      onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
                      placeholder={t("invite_code_placeholder")}
                      className="w-full px-3.5 py-2.5 ps-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-900/50 text-slate-900 dark:text-white text-sm font-mono tracking-wider focus:outline-none focus:ring-2 focus:ring-indigo-500/50 focus:border-indigo-500 transition-all uppercase"
                    />
                    <KeyRound className="w-4 h-4 text-slate-400 absolute start-3 top-3" />
                  </div>
                </div>

                {/* Full Name */}
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    {t("emp_name")} <span className="text-red-500">*</span>
                  </label>
                  <div className="relative">
                    <input
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="مثال: محمد بن سلمان الشمري"
                      className="w-full px-3.5 py-2.5 ps-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-900/50 text-slate-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/50 focus:border-indigo-500 transition-all"
                    />
                    <User className="w-4 h-4 text-slate-400 absolute start-3 top-3" />
                  </div>
                </div>

                {/* National ID & Nationality Grid */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                      {t("national_id_label")}
                    </label>
                    <div className="relative">
                      <input
                        type="text"
                        value={nationalId}
                        onChange={(e) => setNationalId(e.target.value)}
                        placeholder={t("national_id_placeholder")}
                        className="w-full px-3.5 py-2.5 ps-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-900/50 text-slate-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/50 focus:border-indigo-500 transition-all"
                        dir="ltr"
                      />
                      <CreditCard className="w-4 h-4 text-slate-400 absolute start-3 top-3" />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                      {t("nationality_label")}
                    </label>
                    <div className="relative">
                      <input
                        type="text"
                        value={nationality}
                        onChange={(e) => setNationality(e.target.value)}
                        placeholder={t("nationality_placeholder")}
                        className="w-full px-3.5 py-2.5 ps-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-900/50 text-slate-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/50 focus:border-indigo-500 transition-all"
                      />
                      <Globe2 className="w-4 h-4 text-slate-400 absolute start-3 top-3" />
                    </div>
                  </div>
                </div>

                {/* Job Title & Phone Grid */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                      {t("job_title_label")}
                    </label>
                    <div className="relative">
                      <input
                        type="text"
                        value={jobTitle}
                        onChange={(e) => setJobTitle(e.target.value)}
                        placeholder={t("job_title_placeholder")}
                        className="w-full px-3.5 py-2.5 ps-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-900/50 text-slate-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/50 focus:border-indigo-500 transition-all"
                      />
                      <Briefcase className="w-4 h-4 text-slate-400 absolute start-3 top-3" />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                      {t("phone_label")} <span className="text-red-500">*</span>
                    </label>
                    <div className="flex items-center w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-900/50 relative focus-within:ring-2 focus-within:ring-indigo-500/50 focus-within:border-indigo-500 transition-all" dir="ltr">
                      <CountryCodeSelect
                        value={countryCode}
                        onChange={setCountryCode}
                        lang={language}
                      />
                      <div className="flex-1 min-w-0 border-s border-slate-200 dark:border-slate-700">
                        <input
                          type="tel"
                          required
                          value={phone}
                          onChange={(e) => setPhone(e.target.value)}
                          placeholder="5XXXXXXXX"
                          className="w-full h-11 px-3 bg-transparent text-slate-900 dark:text-white text-sm focus:outline-none font-mono tracking-wide"
                          dir="ltr"
                        />
                      </div>
                    </div>
                  </div>
                </div>

                {/* Email Verification + Password */}
                <div className="space-y-3">
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                        {t("email_label")} <span className="text-red-500">*</span>
                      </label>
                      {otpVerified && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                          ✅ تم توثيق البريد
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      <div className="relative flex-1">
                        <input
                          type="email"
                          required
                          disabled={otpVerified}
                          value={email}
                          onChange={(e) => {
                            setEmail(e.target.value);
                            if (otpSent) {
                              setOtpSent(false);
                              setOtpCode("");
                              setOtpFeedback(null);
                            }
                          }}
                          placeholder={t("email_placeholder")}
                          className="w-full px-3.5 py-2.5 ps-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-900/50 text-slate-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/50 focus:border-indigo-500 transition-all disabled:opacity-70 disabled:bg-emerald-50/30 dark:disabled:bg-emerald-950/20"
                          dir="ltr"
                        />
                        <Mail className="w-4 h-4 text-slate-400 absolute start-3 top-3" />
                      </div>
                      {!otpVerified && (
                        <button
                          type="button"
                          disabled={sendingOtp || otpCooldown > 0 || !email.trim()}
                          onClick={handleSendEmailOtp}
                          className="shrink-0 px-3.5 py-2.5 rounded-xl text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white transition shadow-sm disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                          {sendingOtp
                            ? "جاري الإرسال..."
                            : otpCooldown > 0
                            ? `إعادة (${otpCooldown}ث)`
                            : "إرسال كود التحقق"}
                        </button>
                      )}
                    </div>

                    {/* 6-Digit OTP Verification Box */}
                    {otpSent && !otpVerified && (
                      <div className="mt-2.5 flex items-center gap-2 p-2.5 rounded-xl bg-indigo-50/60 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-800/70">
                        <input
                          type="text"
                          inputMode="numeric"
                          maxLength={6}
                          value={otpCode}
                          onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                          placeholder="أدخل الرمز (6 أرقام)"
                          className="flex-1 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-sm font-mono tracking-widest text-center focus:outline-none focus:ring-2 focus:ring-indigo-500"
                          dir="ltr"
                        />
                        <button
                          type="button"
                          disabled={verifyingOtp || otpCode.length !== 6}
                          onClick={handleVerifyEmailOtp}
                          className="shrink-0 px-4 py-2 rounded-lg text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white transition disabled:opacity-50"
                        >
                          {verifyingOtp ? "جاري التحقق..." : "تحقق"}
                        </button>
                      </div>
                    )}

                    {otpFeedback && (
                      <p
                        className={`mt-1.5 text-[11px] font-semibold ${
                          otpFeedback.ok
                            ? "text-emerald-600 dark:text-emerald-400"
                            : "text-rose-600 dark:text-rose-400"
                        }`}
                      >
                        {otpFeedback.text}
                      </p>
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                      {t("password_label")} <span className="text-red-500">*</span>
                    </label>
                    <div className="relative">
                      <input
                        type="password"
                        required
                        minLength={6}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="••••••••"
                        className="w-full px-3.5 py-2.5 ps-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-900/50 text-slate-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/50 focus:border-indigo-500 transition-all"
                        dir="ltr"
                      />
                      <Lock className="w-4 h-4 text-slate-400 absolute start-3 top-3" />
                    </div>
                  </div>
                </div>

                {/* Mandatory Consent Checkbox */}
                <div className="pt-2">
                  <label className="flex items-start gap-2.5 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      required
                      checked={agreedToTerms}
                      onChange={(e) => setAgreedToTerms(e.target.checked)}
                      className="w-4 h-4 mt-0.5 rounded text-indigo-600 focus:ring-indigo-500 border-slate-300 dark:border-slate-600 dark:bg-slate-900"
                    />
                    <span className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                      {language === "ar" ? (
                        <>
                          أوافق على{" "}
                          <Link href="/terms" target="_blank" className="font-bold text-indigo-600 hover:underline">
                            شروط الاستخدام
                          </Link>{" "}
                          و{" "}
                          <Link href="/privacy" target="_blank" className="font-bold text-indigo-600 hover:underline">
                            سياسة الخصوصية
                          </Link>
                        </>
                      ) : (
                        <>
                          I agree to the{" "}
                          <Link href="/terms" target="_blank" className="font-bold text-indigo-600 hover:underline">
                            Terms of Service
                          </Link>{" "}
                          and{" "}
                          <Link href="/privacy" target="_blank" className="font-bold text-indigo-600 hover:underline">
                            Privacy Policy
                          </Link>
                        </>
                      )}
                    </span>
                  </label>
                </div>

                {/* Submit Button */}
                <button
                  type="submit"
                  disabled={!agreedToTerms || !otpVerified || loading}
                  className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-xl font-bold text-sm bg-indigo-600 hover:bg-indigo-700 text-white shadow-md shadow-indigo-600/20 disabled:opacity-50 disabled:cursor-not-allowed transition-all mt-4"
                >
                  {loading ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>{t("joining")}</span>
                    </>
                  ) : (
                    <>
                      <span>{t("join_btn")}</span>
                      <ArrowIcon className="w-4 h-4" />
                    </>
                  )}
                </button>
              </form>

              {/* Already have account */}
              <div className="mt-6 pt-6 border-t border-slate-200 dark:border-slate-700/80 text-center text-xs">
                <Link
                  href="/login"
                  className="font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
                >
                  {t("already_have_account")}
                </Link>
              </div>
            </>
          )}
        </div>
      </main>

      {/* Footer */}
      <footer className="py-4 text-center text-xs text-slate-400 dark:text-slate-500">
        يَومي | Yawmi &copy; {new Date().getFullYear()}
      </footer>
    </div>
  );
}
