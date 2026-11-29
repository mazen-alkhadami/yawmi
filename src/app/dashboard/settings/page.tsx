"use client";

import React, { useContext, useEffect, useState } from "react";
import { CompanyDashboardContext } from "../layout";
import { useLanguage } from "@/contexts/LanguageContext";
import { createClient } from "@/lib/supabase/client";
import { getCachedData, setCachedData } from "@/lib/instantCache";
import { applyDynamicThemeColor, THEME_COLOR_PRESETS } from "@/lib/themeColor";
import { normalizePricingConfig } from "@/lib/usePlatformContact";
import { hasFeature } from "@/lib/planFeatures";
import { CompanySupportRequestModal } from "@/components/CompanySupportRequestModal";
import { PushNotificationToggle } from "@/components/PushNotificationToggle";
import { triggerPushEvent } from "@/lib/push/triggerClient";
import {
  Settings,
  Building2,
  Palette,
  CreditCard,
  Copy,
  Check,
  CheckCircle2,
  Clock,
  XCircle,
  AlertCircle,
  ArrowRight,
  ArrowLeft,
  Sparkles,
  TrendingUp,
  Landmark,
  ExternalLink,
  Loader2,
  Send,
  ShieldCheck,
  MessageSquare,
  ChevronDown,
  ChevronUp,
  Upload,
  Mail,
  Phone,
  FileText,
  MapPin,
  Image as ImageIcon,
} from "lucide-react";

interface UpgradeRequest {
  id: string;
  requested_plan: "pro" | "business";
  billing_cycle: "monthly" | "yearly";
  receipt_url: string | null;
  status: "pending" | "approved" | "rejected";
  admin_note: string | null;
  created_at: string;
}

interface PlatformSettingsData {
  commercial_reg_number: string | null;
  freelance_cert_number: string | null;
  sbc_verification_url: string | null;
  support_whatsapp?: string | null;
  support_email?: string | null;
  bank_transfer_details: {
    bank_name?: string;
    account_name?: string;
    iban?: string;
    account_number?: string;
  } | null;
}

export default function CompanySettingsPage() {
  const { company, profile, refreshData, updateCompanyLocally, requireFeature } = useContext(CompanyDashboardContext);
  const { t, dir } = useLanguage();
  const supabase = createClient();

  const [activeTab, setActiveTab] = useState<"profile" | "subscription">("profile");

  // Profile / Branding State
  const [companyName, setCompanyName] = useState("");
  const [companyPhone, setCompanyPhone] = useState("");
  const [companyEmail, setCompanyEmail] = useState("");
  const [commercialRegister, setCommercialRegister] = useState("");
  const [companyAddress, setCompanyAddress] = useState("");
  const [logoUrl, setLogoUrl] = useState("");
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [logoError, setLogoError] = useState("");
  const [dailyRequiredHours, setDailyRequiredHours] = useState<number>(8);
  const [primaryColor, setPrimaryColor] = useState("#4F46E5");
  const [copiedCode, setCopiedCode] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileSuccess, setProfileSuccess] = useState(false);

  // Usage stats
  const [branchesCount, setBranchesCount] = useState(0);
  const [employeesCount, setEmployeesCount] = useState(0);

  // Platform Bank Settings & Upgrade History
  const [platformSettings, setPlatformSettings] = useState<PlatformSettingsData | null>(null);
  const [upgradeHistory, setUpgradeHistory] = useState<UpgradeRequest[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [showBankDetails, setShowBankDetails] = useState(false);

  // Upgrade Form
  const [requestedPlan, setRequestedPlan] = useState<"pro" | "business">("pro");
  const [billingCycle, setBillingCycle] = useState<"monthly" | "yearly">("monthly");
  const [receiptUrl, setReceiptUrl] = useState("");
  const [submittingUpgrade, setSubmittingUpgrade] = useState(false);
  const [upgradeAlert, setUpgradeAlert] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [supportModalOpen, setSupportModalOpen] = useState(false);
  const [hqSupportHistory, setHqSupportHistory] = useState<any[]>([]);

  useEffect(() => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      const tab = params.get("tab");
      if (tab === "subscription" || tab === "billing") {
        setActiveTab("subscription");
      }
      const upgradeParam = params.get("upgrade");
      if (upgradeParam === "enterprise" || upgradeParam === "business") {
        setRequestedPlan("business");
      } else if (upgradeParam === "pro") {
        setRequestedPlan("pro");
      }
    }
  }, []);

  useEffect(() => {
    if (company?.id) {
      setCompanyName(company.name || "");
      setCompanyPhone(company.phone || "");
      setCompanyEmail(company.email || "");
      setCommercialRegister(company.commercial_register || "");
      setCompanyAddress(company.address || "");
      setLogoUrl(company.logo_url || "");
      setDailyRequiredHours(Number(company.daily_required_hours) > 0 ? Number(company.daily_required_hours) : 8);
      if (company.primary_color) {
        setPrimaryColor(company.primary_color);
      }
      loadSettingsData();
    }
  }, [
    company?.id,
    company?.name,
    company?.phone,
    company?.email,
    company?.commercial_register,
    company?.address,
    company?.logo_url,
    company?.primary_color,
  ]);

  const loadSettingsData = async () => {
    if (!company?.id) return;
    const cacheKey = `settings_${company.id}`;
    const cached = getCachedData<{
      branchesCount: number;
      employeesCount: number;
      platformSettings: any;
      upgradeHistory: any[];
    }>(cacheKey);
    if (cached) {
      setBranchesCount(cached.branchesCount);
      setEmployeesCount(cached.employeesCount);
      if (cached.platformSettings) setPlatformSettings(cached.platformSettings);
      setUpgradeHistory(cached.upgradeHistory || []);
    }

    try {
      const [bRes, eRes, platRes, upgRes, supRes] = await Promise.all([
        supabase
          .from("branches")
          .select("id", { count: "exact", head: true })
          .eq("company_id", company.id)
          .eq("is_active", true),
        supabase
          .from("profiles")
          .select("id", { count: "exact", head: true })
          .eq("company_id", company.id)
          .neq("status", "suspended"),
        supabase.from("platform_settings").select("*").limit(1).maybeSingle(),
        supabase
          .from("upgrade_requests")
          .select("*")
          .eq("company_id", company.id)
          .order("created_at", { ascending: false }),
        fetch("/api/hq/support-requests", { cache: "no-store" })
          .then((r) => r.json())
          .catch(() => ({ data: [] })),
      ]);
      if (Array.isArray(supRes?.data)) {
        setHqSupportHistory(supRes.data);
      }

      const bCount = bRes.count || 0;
      const eCount = eRes.count || 0;
      setBranchesCount(bCount);
      setEmployeesCount(eCount);
      if (platRes.data) setPlatformSettings(platRes.data);
      const upgList = upgRes.data || [];
      setUpgradeHistory(upgList);

      setCachedData(cacheKey, {
        branchesCount: bCount,
        employeesCount: eCount,
        platformSettings: platRes.data || null,
        upgradeHistory: upgList,
      });
    } catch (err) {
      console.error("Error fetching settings data:", err);
    }
  };

  const fetchUpgradeHistory = async () => {
    if (!company?.id) return;
    setLoadingHistory(true);
    try {
      const { data } = await supabase
        .from("upgrade_requests")
        .select("*")
        .eq("company_id", company.id)
        .order("created_at", { ascending: false });

      setUpgradeHistory(data || []);
    } catch (err) {
      console.error("Error fetching upgrade history:", err);
    } finally {
      setLoadingHistory(false);
    }
  };

  // Upload Company Logo to Supabase Storage
  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !company?.id) return;
    setLogoError("");
    if (file.size > 2 * 1024 * 1024) {
      setLogoError(dir === "rtl" ? "الحد الأقصى لحجم الشعار 2 ميجابايت" : "Max logo size is 2MB");
      return;
    }

    setUploadingLogo(true);
    try {
      const ext = file.name.split(".").pop()?.toLowerCase() || "png";
      const filePath = `${company.id}/logo_${Date.now()}.${ext}`;
      const { error: uploadErr } = await supabase.storage
        .from("company-logos")
        .upload(filePath, file, { upsert: true, contentType: file.type });

      if (uploadErr) throw uploadErr;

      const { data: publicUrlData } = supabase.storage.from("company-logos").getPublicUrl(filePath);
      setLogoUrl(publicUrlData.publicUrl);
    } catch (err: any) {
      console.error("Logo upload error:", err);
      setLogoError(err?.message || (dir === "rtl" ? "تعذر رفع الشعار" : "Failed to upload logo"));
    } finally {
      setUploadingLogo(false);
    }
  };

  // Save Company Profile / Branding
  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!company?.id) return;
    if (!requireFeature("custom_branding")) return;
    setSavingProfile(true);
    setProfileSuccess(false);

    try {
      const payload = {
        name: companyName.trim(),
        phone: companyPhone.trim() || null,
        email: companyEmail.trim() || null,
        commercial_register: commercialRegister.trim() || null,
        address: companyAddress.trim() || null,
        logo_url: logoUrl.trim() || null,
        daily_required_hours: Number(dailyRequiredHours) > 0 ? Number(dailyRequiredHours) : 8,
        primary_color: primaryColor,
      };

      const res = await fetch("/api/company/plan-action", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "update_branding", payload }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (json?.code === "UPGRADE_REQUIRED") {
          requireFeature("custom_branding");
          return;
        }
        throw new Error(json?.error || "Error saving company profile");
      }

      // Update state and layout context immediately so brand color applies instantly
      applyDynamicThemeColor(primaryColor);
      if (json?.data) {
        updateCompanyLocally(json.data);
      }

      setProfileSuccess(true);
      await refreshData();
      setTimeout(() => setProfileSuccess(false), 3000);
    } catch (err: any) {
      alert("Error saving company profile: " + (err.message || err));
    } finally {
      setSavingProfile(false);
    }
  };

  // Submit Upgrade Request
  const handleSubmitUpgrade = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!company?.id) return;
    setSubmittingUpgrade(true);
    setUpgradeAlert(null);

    try {
      const { error } = await supabase.from("upgrade_requests").insert({
        company_id: company.id,
        requested_plan: requestedPlan,
        billing_cycle: billingCycle,
        receipt_url: receiptUrl.trim() || null,
        status: "pending",
      });

      if (error) throw error;
      setUpgradeAlert({
        type: "success",
        text: "تم إرسال طلب الترقية بنجاح! سيقوم فريق الإدارة بمراجعة الحوالة وتفعيل الباقة خلال 24 ساعة.",
      });
      triggerPushEvent({
        event: "upgrade_requested",
        title: "طلب ترقية باقة جديد",
        body: `قدّمت شركة "${company.name}" طلب ترقية إلى باقة ${requestedPlan.toUpperCase()}.`,
        url: "/hq",
      });
      setReceiptUrl("");
      await fetchUpgradeHistory();
    } catch (err: any) {
      setUpgradeAlert({
        type: "error",
        text: "فشل إرسال طلب الترقية: " + (err.message || err),
      });
    } finally {
      setSubmittingUpgrade(false);
    }
  };

  return (
    <div className="space-y-6 font-cairo">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Settings className="w-5 h-5 text-indigo-600" />
            <span>{t("company_settings_title")}</span>
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            إدارة الهوية المؤسسية وترقية سعة الفروع والموظفين
          </p>
        </div>

        {/* Tab Switcher */}
        <div className="flex items-center gap-1 p-1 bg-slate-200 dark:bg-slate-800 rounded-xl">
          <button
            onClick={() => setActiveTab("profile")}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition ${
              activeTab === "profile"
                ? "bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-sm"
                : "text-slate-600 dark:text-slate-400 hover:text-slate-900"
            }`}
          >
            {t("tab_company_profile")}
          </button>
          <button
            onClick={() => setActiveTab("subscription")}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 ${
              activeTab === "subscription"
                ? "bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-sm"
                : "text-slate-600 dark:text-slate-400 hover:text-slate-900"
            }`}
          >
            <Sparkles className="w-3.5 h-3.5 text-amber-500" />
            <span>{t("tab_subscription_upgrades")}</span>
          </button>
        </div>
      </div>

      {/* TAB 1: Company Profile & Identity */}
      {activeTab === "profile" && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Main Profile Form */}
          <div className="lg:col-span-2 rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 p-6 shadow-sm space-y-5">
            <h2 className="text-sm font-bold pb-2 border-b border-slate-100 dark:border-slate-700 flex items-center gap-2">
              <Building2 className="w-4 h-4 text-indigo-600" />
              <span>بيانات وهوية المنشأة</span>
            </h2>

            {profileSuccess && (
              <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs font-bold text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                <span>تم تحديث بيانات وهوية المنشأة بنجاح!</span>
              </div>
            )}

            <form onSubmit={handleSaveProfile} className="space-y-4 text-xs">
              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                  اسم المنشأة / الشركة *
                </label>
                <input
                  type="text"
                  required
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  className="w-full p-3 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 text-sm font-bold"
                />
              </div>

              {/* Company Logo Upload & Preview */}
              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                  {dir === "rtl" ? "شعار الشركة (يظهر في بطاقة الموظف الذكية)" : "Company Logo (shown on Employee Smart ID)"}
                </label>
                <div className="flex flex-wrap items-center gap-4">
                  <div className="w-16 h-16 rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 flex items-center justify-center overflow-hidden shrink-0">
                    {logoUrl ? (
                      <img src={logoUrl} alt="Company Logo" className="w-full h-full object-contain p-1.5" />
                    ) : (
                      <ImageIcon className="w-6 h-6 text-slate-400" />
                    )}
                  </div>
                  <div className="flex-1 min-w-[200px] space-y-1.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      <label className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-800 cursor-pointer transition">
                        {uploadingLogo ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                        <span>{uploadingLogo ? (dir === "rtl" ? "جاري الرفع..." : "Uploading...") : (dir === "rtl" ? "رفع شعار جديد" : "Upload Logo")}</span>
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp,image/svg+xml"
                          onChange={handleLogoUpload}
                          className="hidden"
                          disabled={uploadingLogo}
                        />
                      </label>
                      {logoUrl && (
                        <button
                          type="button"
                          onClick={() => setLogoUrl("")}
                          className="px-2.5 py-2 rounded-xl text-xs font-bold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition"
                        >
                          {dir === "rtl" ? "إزالة" : "Remove"}
                        </button>
                      )}
                    </div>
                    {logoError && <p className="text-[11px] text-rose-600 font-bold">{logoError}</p>}
                  </div>
                </div>
              </div>

              {/* Extended Company Profile Fields */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1.5 flex items-center gap-1.5">
                    <Phone className="w-3.5 h-3.5 text-slate-400" />
                    <span>{dir === "rtl" ? "رقم الهاتف الرسمي" : "Official Phone"}</span>
                  </label>
                  <input
                    type="tel"
                    value={companyPhone}
                    onChange={(e) => setCompanyPhone(e.target.value)}
                    placeholder="+966 5X XXX XXXX"
                    className="w-full p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 text-xs font-bold"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1.5 flex items-center gap-1.5">
                    <Mail className="w-3.5 h-3.5 text-slate-400" />
                    <span>{dir === "rtl" ? "البريد الإلكتروني للشركة" : "Company Email"}</span>
                  </label>
                  <input
                    type="email"
                    value={companyEmail}
                    onChange={(e) => setCompanyEmail(e.target.value)}
                    placeholder="hr@company.com"
                    className="w-full p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 text-xs font-bold"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1.5 flex items-center gap-1.5">
                    <FileText className="w-3.5 h-3.5 text-slate-400" />
                    <span>{dir === "rtl" ? "رقم السجل التجاري" : "Commercial Register"}</span>
                  </label>
                  <input
                    type="text"
                    value={commercialRegister}
                    onChange={(e) => setCommercialRegister(e.target.value)}
                    placeholder="1010XXXXXX"
                    className="w-full p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 text-xs font-mono font-bold"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1.5 flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-slate-400" />
                    <span>{dir === "rtl" ? "العنوان الوطني / المقر" : "Headquarters Address"}</span>
                  </label>
                  <input
                    type="text"
                    value={companyAddress}
                    onChange={(e) => setCompanyAddress(e.target.value)}
                    placeholder={dir === "rtl" ? "الرياض، حي العليا..." : "Riyadh, Al Olaya..."}
                    className="w-full p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 text-xs font-bold"
                  />
                </div>
              </div>

              {/* Daily Required Hours */}
              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1.5 flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-slate-400" />
                  <span>{dir === "rtl" ? "ساعات العمل اليومية المطلوبة (للاحتساب الكامل والعمل الإضافي)" : "Required Daily Work Hours (Full Shift & Overtime)"}</span>
                </label>
                <div className="flex items-center gap-2.5">
                  <input
                    type="number"
                    min={1}
                    max={24}
                    step={0.5}
                    value={dailyRequiredHours}
                    onChange={(e) => setDailyRequiredHours(Number(e.target.value))}
                    className="w-28 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 text-xs font-mono font-bold"
                  />
                  <span className="text-xs text-slate-500">
                    {dir === "rtl" ? "ساعة / يوم (الافتراضي 8 ساعات — يدعم الدوام المتصل أو الفترتين)" : "hours / day (default 8h — supports single or split shifts)"}
                  </span>
                </div>
              </div>

              {/* Primary Color Picker */}
              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                  {t("company_primary_color")}
                </label>
                <div className="flex flex-wrap items-center gap-3">
                  <div
                    className="w-9 h-9 rounded-xl border border-slate-300 dark:border-slate-600 shadow-sm shrink-0"
                    style={{ backgroundColor: primaryColor }}
                  />
                  {/* 12 Distinct Color Presets */}
                  <div className="flex items-center gap-2 flex-wrap">
                    {THEME_COLOR_PRESETS.map((preset) => (
                      <button
                        key={preset.hex}
                        type="button"
                        onClick={() => {
                          setPrimaryColor(preset.hex);
                          applyDynamicThemeColor(preset.hex);
                        }}
                        className={`w-7 h-7 rounded-full border-2 transition ${
                          primaryColor.toLowerCase() === preset.hex.toLowerCase()
                            ? "border-slate-900 dark:border-white scale-110 shadow-sm"
                            : "border-transparent hover:scale-105"
                        }`}
                        style={{ backgroundColor: preset.hex }}
                        title={dir === "rtl" ? preset.nameAr : preset.nameEn}
                      />
                    ))}
                  </div>
                </div>
              </div>

              <div className="pt-2">
                <button
                  type="submit"
                  disabled={savingProfile}
                  className="py-2.5 px-6 rounded-xl font-bold bg-indigo-600 text-white hover:bg-indigo-700 transition flex items-center gap-2 shadow-sm disabled:opacity-50"
                >
                  {savingProfile ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Check className="w-4 h-4" />
                  )}
                  <span>{t("save")}</span>
                </button>
              </div>
            </form>
          </div>

          {/* Quick Info & Invite Code Card */}
          <div className="rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 p-6 shadow-sm space-y-4">
            <h2 className="text-sm font-bold pb-2 border-b border-slate-100 dark:border-slate-700">
              كود دعوة الموظفين
            </h2>

            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-center space-y-2">
              <span className="text-[11px] text-slate-400 block">كود انضمام الموظفين</span>
              <div className="text-2xl font-black font-mono tracking-widest text-indigo-600 dark:text-indigo-400">
                {company?.invite_code}
              </div>
              <button
                onClick={() => {
                  navigator.clipboard.writeText(company?.invite_code || "");
                  setCopiedCode(true);
                  setTimeout(() => setCopiedCode(false), 2000);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 transition shadow-sm"
              >
                {copiedCode ? (
                  <Check className="w-3.5 h-3.5 text-emerald-500" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>{copiedCode ? t("copied") : t("copy_code")}</span>
              </button>
            </div>

            <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
              يمكن لموظفيك إدخال هذا الرمز عند التسجيل عبر صفحة الانضمام (Join) لتقديم طلب الانضمام إلى منشأتك.
            </p>

            <PushNotificationToggle language={dir === "rtl" ? "ar" : "en"} accentColor={primaryColor} />
          </div>
        </div>
      )}

      {/* TAB 2: Subscription & Upgrades */}
      {activeTab === "subscription" && (
        <div className="space-y-6">
          {/* Plan Quotas Usage Card */}
          <div className="p-6 rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shadow-sm space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-700">
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-base font-bold">
                    الباقة الحالية:{" "}
                    <span className="uppercase text-indigo-600 dark:text-indigo-400">
                      {company?.plan}
                    </span>
                  </h2>
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-400">
                    نشط
                  </span>
                </div>
                {company?.subscription_ends_at && (
                  <p className="text-xs text-slate-400 mt-1">
                    {t("subscription_renews_at")}:{" "}
                    {new Date(company.subscription_ends_at).toLocaleDateString()}
                  </p>
                )}
              </div>

              <span className="text-xs text-slate-500 font-bold">
                {t("plan_usage")}
              </span>
            </div>

            {/* Quota Progress Bars */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
              {/* Branches Quota */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs font-bold">
                  <span>الفروع المفعلة:</span>
                  <span className="font-mono">
                    {branchesCount} / {company?.custom_max_branches ?? company?.max_branches ?? 1}
                  </span>
                </div>
                <div className="w-full h-2 rounded-full bg-slate-100 dark:bg-slate-700 overflow-hidden">
                  <div
                    className="h-full bg-indigo-600 rounded-full transition-all"
                    style={{
                      width: `${Math.min(100, (branchesCount / (company?.custom_max_branches ?? company?.max_branches ?? 1)) * 100)}%`,
                    }}
                  />
                </div>
              </div>

              {/* Employees Quota */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs font-bold">
                  <span>الموظفون المسجلون:</span>
                  <span className="font-mono">
                    {employeesCount} / {company?.custom_max_employees ?? company?.max_employees ?? 5}
                  </span>
                </div>
                <div className="w-full h-2 rounded-full bg-slate-100 dark:bg-slate-700 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all ${
                      employeesCount >= (company?.custom_max_employees ?? company?.max_employees ?? 5)
                        ? "bg-amber-500"
                        : "bg-emerald-500"
                    }`}
                    style={{
                      width: `${Math.min(100, (employeesCount / (company?.custom_max_employees ?? company?.max_employees ?? 5)) * 100)}%`,
                    }}
                  />
                </div>
              </div>
            </div>

            {company?.custom_plan_notes && (
              <div className="p-3 rounded-xl bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800 text-xs text-indigo-800 dark:text-indigo-200 font-semibold">
                {company.custom_plan_notes}
              </div>
            )}
          </div>

          {/* Pricing Comparison Cards */}
          {(() => {
            const cfg = normalizePricingConfig((platformSettings as any)?.pricing_config);
            return (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {/* Starter */}
                <div className="p-5 rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 space-y-3">
                  <span className="text-xs font-bold text-slate-400 block uppercase">Starter</span>
                  <div className="text-2xl font-black">
                    {cfg.starter.monthly === 0 ? (
                      "مجاناً"
                    ) : (
                      <>
                        {cfg.starter.monthly}{" "}
                        <span className="text-xs font-normal text-slate-400">ريال / شهرياً</span>
                      </>
                    )}
                  </div>
                  <p className="text-xs text-slate-500">للشركات الناشئة والمتاجر الفردية</p>
                  <ul className="text-xs space-y-2 pt-2 border-t border-slate-100 dark:border-slate-700">
                    <li className="flex items-center gap-1.5 font-bold">
                      <Check className="w-3.5 h-3.5 text-emerald-500" />
                      <span>
                        {cfg.starter.max_branches === 1
                          ? "فرع واحد فقط (1 Branch)"
                          : `حتى ${cfg.starter.max_branches} فروع`}
                      </span>
                    </li>
                    <li className="flex items-center gap-1.5 font-bold">
                      <Check className="w-3.5 h-3.5 text-emerald-500" />
                      <span>حتى {cfg.starter.max_employees} موظفين</span>
                    </li>
                    <li className="flex items-center gap-1.5 text-slate-400">
                      <Check className="w-3.5 h-3.5" />
                      <span>حضور GPS وبوابة المشرف</span>
                    </li>
                  </ul>
                </div>

                {/* Pro */}
                <div className="p-5 rounded-2xl bg-white dark:bg-slate-800 border-2 border-indigo-600 shadow-md relative space-y-3">
                  <span className="absolute top-3 end-3 px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-100 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">
                    الأكثر طلباً
                  </span>
                  <span className="text-xs font-bold text-indigo-600 block uppercase">Pro</span>
                  <div className="text-2xl font-black">
                    {cfg.pro.monthly}{" "}
                    <span className="text-xs font-normal text-slate-400">ريال / شهرياً</span>
                  </div>
                  <p className="text-xs text-slate-500">للشركات المتوسطة والمتوسعة</p>
                  <ul className="text-xs space-y-2 pt-2 border-t border-slate-100 dark:border-slate-700">
                    <li className="flex items-center gap-1.5 font-bold text-indigo-600">
                      <Check className="w-3.5 h-3.5" />
                      <span>حتى {cfg.pro.max_branches} فروع معتمدة</span>
                    </li>
                    <li className="flex items-center gap-1.5 font-bold text-indigo-600">
                      <Check className="w-3.5 h-3.5" />
                      <span>حتى {cfg.pro.max_employees} موظفاً</span>
                    </li>
                    <li className="flex items-center gap-1.5 font-bold">
                      <Check className="w-3.5 h-3.5 text-emerald-500" />
                      <span>تصدير تقارير Excel و PDF</span>
                    </li>
                  </ul>
                </div>

                {/* Business */}
                <div className="p-5 rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 space-y-3">
                  <span className="text-xs font-bold text-purple-600 block uppercase">Business</span>
                  <div className="text-2xl font-black">
                    {cfg.enterprise.monthly}{" "}
                    <span className="text-xs font-normal text-slate-400">ريال / شهرياً</span>
                  </div>
                  <p className="text-xs text-slate-500">للمؤسسات والشركات الكبيرة</p>
                  <ul className="text-xs space-y-2 pt-2 border-t border-slate-100 dark:border-slate-700">
                    <li className="flex items-center gap-1.5 font-bold text-purple-600">
                      <Check className="w-3.5 h-3.5" />
                      <span>
                        {cfg.enterprise.max_branches >= 99
                          ? "فروع غير محدودة (Unlimited)"
                          : `حتى ${cfg.enterprise.max_branches} فروع`}
                      </span>
                    </li>
                    <li className="flex items-center gap-1.5 font-bold text-purple-600">
                      <Check className="w-3.5 h-3.5" />
                      <span>
                        {cfg.enterprise.max_employees >= 999
                          ? "موظفون غير محدودين (Unlimited)"
                          : `حتى ${cfg.enterprise.max_employees} موظفاً`}
                      </span>
                    </li>
                    <li className="flex items-center gap-1.5 font-bold">
                      <Check className="w-3.5 h-3.5 text-emerald-500" />
                      <span>دعم فني وأولوية قصوى</span>
                    </li>
                  </ul>
                </div>
              </div>
            );
          })()}

          {/* Dynamic Contact Upgrade Banner (WhatsApp / Email) */}
          {(platformSettings?.support_whatsapp?.trim() || platformSettings?.support_email?.trim()) && (
            <div className="p-5 rounded-2xl bg-gradient-to-r from-emerald-600 via-teal-600 to-emerald-700 text-white shadow-md flex flex-col md:flex-row items-center justify-between gap-4">
              <div className="space-y-1 text-center md:text-start">
                <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/20 text-xs font-bold">
                  <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                  <span>ترقية فورية ميسرة</span>
                </div>
                <h3 className="text-base font-extrabold">تواصل معنا لإتمام الترقية المباشرة</h3>
                <p className="text-xs text-emerald-100 max-w-xl">
                  نوفر لك خيارات تحويل بنكي ودفع مرن مع تفعيل فوري للباقة عبر فريق خدمة العملاء.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                {platformSettings?.support_whatsapp?.trim() && (
                  <a
                    href={`https://wa.me/${platformSettings.support_whatsapp.replace(/[^\d]/g, "")}?text=${encodeURIComponent(
                      `مرحباً فريق يومي، أود ترقية اشتراك منشأتنا (${company?.name || ""}) إلى باقة ${requestedPlan.toUpperCase()} (${billingCycle === "yearly" ? "سنوي" : "شهري"}). كود الشركة: ${company?.invite_code || ""}`
                    )}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-5 py-2.5 rounded-xl font-bold bg-white text-emerald-950 hover:bg-emerald-50 transition text-xs shadow-md flex items-center gap-2"
                  >
                    <MessageSquare className="w-4 h-4 text-emerald-600" />
                    <span>تواصل عبر واتساب</span>
                  </a>
                )}
                {platformSettings?.support_email?.trim() && (
                  <a
                    href={`mailto:${platformSettings.support_email.trim()}?subject=${encodeURIComponent(
                      `طلب ترقية باقة - ${company?.name || ""}`
                    )}`}
                    className="px-5 py-2.5 rounded-xl font-bold bg-white/15 hover:bg-white/25 text-white border border-white/30 transition text-xs shadow-md flex items-center gap-2"
                  >
                    <Mail className="w-4 h-4" />
                    <span>تواصل عبر البريد</span>
                  </a>
                )}
              </div>
            </div>
          )}

          {/* Official Bank Transfer Details & Upgrade Request Form */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Bank Transfer Details (Only rendered if Super Admin filled them) */}
            {(platformSettings?.bank_transfer_details?.bank_name?.trim() ||
              platformSettings?.bank_transfer_details?.account_name?.trim() ||
              platformSettings?.bank_transfer_details?.iban?.trim() ||
              platformSettings?.bank_transfer_details?.account_number?.trim()) && (
              <div className="p-6 rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shadow-sm space-y-4">
                <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-700">
                  <h3 className="text-sm font-bold flex items-center gap-2">
                    <Landmark className="w-4 h-4 text-indigo-600" />
                    <span>{t("bank_transfer_info")}</span>
                  </h3>
                  <button
                    type="button"
                    onClick={() => setShowBankDetails(!showBankDetails)}
                    className="inline-flex items-center gap-1 text-xs font-bold text-indigo-600 dark:text-indigo-400 hover:underline"
                  >
                    <span>{showBankDetails ? "إخفاء التفاصيل" : "عرض بيانات الحساب"}</span>
                    {showBankDetails ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                  </button>
                </div>

                {showBankDetails ? (
                  <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs space-y-2.5 animate-fade-in-up">
                    {platformSettings?.bank_transfer_details?.bank_name?.trim() && (
                      <div>
                        <span className="text-slate-400 block">{t("bank_name")}:</span>
                        <span className="font-bold">{platformSettings.bank_transfer_details.bank_name}</span>
                      </div>
                    )}

                    {platformSettings?.bank_transfer_details?.account_name?.trim() && (
                      <div>
                        <span className="text-slate-400 block">{t("account_name")}:</span>
                        <span className="font-bold">{platformSettings.bank_transfer_details.account_name}</span>
                      </div>
                    )}

                    {platformSettings?.bank_transfer_details?.account_number?.trim() && (
                      <div>
                        <span className="text-slate-400 block">{dir === "rtl" ? "رقم الحساب" : "Account Number"}:</span>
                        <span className="font-mono font-bold text-slate-800 dark:text-slate-100 block">
                          {platformSettings.bank_transfer_details.account_number}
                        </span>
                      </div>
                    )}

                    {platformSettings?.bank_transfer_details?.iban?.trim() && (
                      <div>
                        <span className="text-slate-400 block">{t("iban")}:</span>
                        <span className="font-mono font-bold text-indigo-600 dark:text-indigo-400 text-sm block">
                          {platformSettings.bank_transfer_details.iban}
                        </span>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-700/60 text-xs text-slate-500 text-center space-y-1">
                    <p className="font-bold text-slate-700 dark:text-slate-300">التحويل البنكي المباشر (اختياري)</p>
                    <p>انقر على "عرض بيانات الحساب" للاطلاع على الآيبان والحساب البنكي.</p>
                  </div>
                )}
              </div>
            )}

            {/* Upgrade Submission Form */}
            <div className="p-6 rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shadow-sm space-y-4">
              <h3 className="text-sm font-bold pb-2 border-b border-slate-100 dark:border-slate-700 flex items-center gap-2">
                <Send className="w-4 h-4 text-indigo-600" />
                <span>تقديم طلب ترقية وإرسال الإيصال</span>
              </h3>

              {upgradeAlert && (
                <div
                  className={`p-3 rounded-xl text-xs font-bold border ${
                    upgradeAlert.type === "success"
                      ? "bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300"
                      : "bg-rose-50 text-rose-800 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300"
                  }`}
                >
                  {upgradeAlert.text}
                </div>
              )}

              <form onSubmit={handleSubmitUpgrade} className="space-y-3.5 text-xs">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                      الباقة المطلوبة *
                    </label>
                    <select
                      value={requestedPlan}
                      onChange={(e) => setRequestedPlan(e.target.value as any)}
                      className="w-full p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-bold focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    >
                      <option value="pro">باقة Pro (5 فروع / 50 موظف)</option>
                      <option value="business">باقة Business (غير محدود)</option>
                    </select>
                  </div>

                  <div>
                    <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                      دورة الفوترة *
                    </label>
                    <select
                      value={billingCycle}
                      onChange={(e) => setBillingCycle(e.target.value as any)}
                      className="w-full p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-bold focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    >
                      <option value="monthly">شهري (Monthly)</option>
                      <option value="yearly">سنوي (خصم شهرين مجاناً)</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    {t("receipt_link")} *
                  </label>
                  <input
                    type="text"
                    required
                    value={receiptUrl}
                    onChange={(e) => setReceiptUrl(e.target.value)}
                    placeholder="رابط صورة الإيصال أو رقم الحوالة المرجعي..."
                    className="w-full p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                <div className="pt-2">
                  <button
                    type="submit"
                    disabled={submittingUpgrade}
                    className="w-full py-2.5 px-4 rounded-xl font-bold bg-indigo-600 text-white hover:bg-indigo-700 transition flex items-center justify-center gap-1.5 shadow-sm disabled:opacity-50"
                  >
                    {submittingUpgrade ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Send className="w-4 h-4" />
                    )}
                    <span>{t("upgrade_request_btn")}</span>
                  </button>
                </div>
              </form>
            </div>
          </div>

          {/* Past Upgrade Requests Table */}
          <div className="rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 p-6 shadow-sm space-y-4">
            <h3 className="text-sm font-bold pb-2 border-b border-slate-100 dark:border-slate-700">
              {t("upgrade_history_title")}
            </h3>

            {loadingHistory ? (
              <div className="py-8 text-center text-slate-400">
                <Loader2 className="w-6 h-6 animate-spin text-indigo-600 mx-auto mb-2" />
                <p className="text-xs">{t("loading")}</p>
              </div>
            ) : upgradeHistory.length === 0 ? (
              <p className="text-xs text-slate-400 py-6 text-center">
                لا توجد طلبات ترقية سابقة مسجلة.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left rtl:text-right">
                  <thead className="bg-slate-50 dark:bg-slate-900/50 text-slate-500 font-bold border-b border-slate-200 dark:border-slate-700">
                    <tr>
                      <th className="p-3">تاريخ الطلب</th>
                      <th className="p-3">الباقة المطلوبة</th>
                      <th className="p-3">الدورة</th>
                      <th className="p-3">مرجع الإيصال</th>
                      <th className="p-3">الحالة</th>
                      <th className="p-3">ملاحظة الإدارة</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-700/60">
                    {upgradeHistory.map((req) => (
                      <tr key={req.id}>
                        <td className="p-3 font-mono">
                          {new Date(req.created_at).toLocaleDateString()}
                        </td>
                        <td className="p-3 font-bold uppercase text-indigo-600">
                          {req.requested_plan}
                        </td>
                        <td className="p-3">
                          {req.billing_cycle === "yearly" ? "سنوي" : "شهري"}
                        </td>
                        <td className="p-3 truncate max-w-[150px]">
                          {req.receipt_url || "--"}
                        </td>
                        <td className="p-3">
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                              req.status === "approved"
                                ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
                                : req.status === "rejected"
                                ? "bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300"
                                : "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300"
                            }`}
                          >
                            {req.status === "approved"
                              ? "تم التفعيل"
                              : req.status === "rejected"
                              ? "مرفوض"
                              : "قيد المراجعة"}
                          </span>
                        </td>
                        <td className="p-3 text-slate-500">
                          {req.admin_note || "--"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Platform Support / Change Requests Card */}
      <div className="p-6 rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              تقديم طلب تعديل لإدارة المنصة
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              لتصحيح خطأ إملائي في التسجيل أو طلب استثناء إداري لمرة واحدة خارج الباقة.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setSupportModalOpen(true)}
            className="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-sm transition shrink-0"
          >
            تقديم طلب تعديل لإدارة المنصة
          </button>
        </div>

        {hqSupportHistory.length > 0 && (
          <div className="space-y-2 pt-3 border-t border-slate-100 dark:border-slate-700">
            <span className="text-[11px] font-bold text-slate-500 block">الطلبات المرسلة مؤخراً:</span>
            <div className="space-y-2">
              {hqSupportHistory.slice(0, 5).map((req) => (
                <div
                  key={req.id}
                  className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-3 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-bold text-slate-800 dark:text-slate-100 truncate">{req.subject}</div>
                    <div className="text-[11px] text-slate-400 truncate">{req.details}</div>
                  </div>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                      req.status === "completed"
                        ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
                        : req.status === "rejected"
                        ? "bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300"
                        : "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300"
                    }`}
                  >
                    {req.status === "completed"
                      ? "مكتمل"
                      : req.status === "rejected"
                      ? "مرفوض"
                      : "قيد المراجعة"}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      <CompanySupportRequestModal
        isOpen={supportModalOpen}
        onClose={() => setSupportModalOpen(false)}
        defaultType="profile_change"
        onSubmitted={loadSettingsData}
      />
    </div>
  );
}
