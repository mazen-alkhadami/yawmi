"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { useLanguage } from "@/contexts/LanguageContext";
import { YawmiLogo } from "@/components/yawmi-logo";
import { LanguageToggle } from "@/components/language-toggle";
import { ThemeToggle } from "@/components/theme-toggle";
import { AppSplashScreen } from "@/components/AppSplashScreen";
import { applyDynamicThemeColor, THEME_COLOR_PRESETS } from "@/lib/themeColor";
import { clearUserCache } from "@/lib/instantCache";
import { triggerPushEvent } from "@/lib/push/triggerClient";
import {
  Sparkles,
  Building2,
  MapPin,
  CalendarClock,
  ArrowRight,
  ArrowLeft,
  Check,
  Loader2,
  Upload,
  Image as ImageIcon,
  Navigation,
  SkipForward,
} from "lucide-react";

const TIMEZONES = [
  { value: "Asia/Riyadh", labelAr: "الرياض / السعودية (Asia/Riyadh)", labelEn: "Riyadh (Asia/Riyadh)" },
  { value: "Asia/Dubai", labelAr: "دبي / الإمارات (Asia/Dubai)", labelEn: "Dubai (Asia/Dubai)" },
  { value: "Asia/Aden", labelAr: "عدن / اليمن (Asia/Aden)", labelEn: "Aden / Yemen (Asia/Aden)" },
  { value: "Asia/Kuwait", labelAr: "الكويت (Asia/Kuwait)", labelEn: "Kuwait (Asia/Kuwait)" },
  { value: "Asia/Qatar", labelAr: "الدوحة / قطر (Asia/Qatar)", labelEn: "Doha (Asia/Qatar)" },
  { value: "Africa/Cairo", labelAr: "القاهرة / مصر (Africa/Cairo)", labelEn: "Cairo (Africa/Cairo)" },
  { value: "Asia/Amman", labelAr: "عمّان / الأردن (Asia/Amman)", labelEn: "Amman (Asia/Amman)" },
];

export default function CompanyOnboardingPage() {
  const router = useRouter();
  const supabase = createClient();
  const { dir, language } = useLanguage();
  const ArrowNext = dir === "rtl" ? ArrowLeft : ArrowRight;
  const ArrowBack = dir === "rtl" ? ArrowRight : ArrowLeft;

  const [loading, setLoading] = useState(true);
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [profile, setProfile] = useState<any>(null);
  const [companyId, setCompanyId] = useState<string | null>(null);

  // Step 2: Identity & Theme
  const [companyName, setCompanyName] = useState("");
  const [timezone, setTimezone] = useState("Asia/Riyadh");
  const [logoUrl, setLogoUrl] = useState("");
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [primaryColor, setPrimaryColor] = useState("#4F46E5");

  // Step 3: First Branch & Geofence
  const [existingBranchId, setExistingBranchId] = useState<string | null>(null);
  const [branchName, setBranchName] = useState("الفرع الرئيسي");
  const [lat, setLat] = useState<string>("24.7136");
  const [lng, setLng] = useState<string>("46.6753");
  const [radiusMeters, setRadiusMeters] = useState<number>(100);
  const [gpsLoading, setGpsLoading] = useState(false);

  // Step 4: Work Hours & Default Shift
  const [dailyRequiredHours, setDailyRequiredHours] = useState<number>(8);
  const [existingShiftId, setExistingShiftId] = useState<string | null>(null);
  const [shiftName, setShiftName] = useState("الوردية الصباحية");
  const [shiftStart, setShiftStart] = useState("09:00");
  const [shiftEnd, setShiftEnd] = useState("17:00");
  const [graceMinutes, setGraceMinutes] = useState<number>(15);

  useEffect(() => {
    const init = async () => {
      try {
        const { data: sessionData } = await supabase.auth.getSession();
        let userId = sessionData?.session?.user?.id;
        if (!userId) {
          const { data: userData } = await supabase.auth.getUser();
          userId = userData?.user?.id;
        }
        if (!userId) {
          router.push("/login");
          return;
        }

        const { data: prof } = await supabase
          .from("profiles")
          .select(
            "id, full_name, role, company_id, companies:company_id(id, name, logo_url, primary_color, timezone, daily_required_hours, onboarding_completed)"
          )
          .eq("id", userId)
          .maybeSingle();

        if (!prof || !prof.company_id) {
          router.push("/login");
          return;
        }

        if (prof.role !== "company_manager" && prof.role !== "company_admin") {
          router.push(prof.role === "super_admin" ? "/hq" : prof.role === "branch_supervisor" ? "/supervisor" : "/app");
          return;
        }

        const comp = (prof as any).companies;
        if (comp?.onboarding_completed) {
          router.push("/dashboard");
          return;
        }

        setProfile(prof);
        setCompanyId(prof.company_id);
        setCompanyName(comp?.name || "");
        setTimezone(comp?.timezone || "Asia/Riyadh");
        setLogoUrl(comp?.logo_url || "");
        const color = comp?.primary_color || "#4F46E5";
        setPrimaryColor(color);
        applyDynamicThemeColor(color);
        if (comp?.daily_required_hours) {
          setDailyRequiredHours(Number(comp.daily_required_hours));
        }

        // Check if a branch or shift already exists
        const [brRes, shRes] = await Promise.all([
          supabase.from("branches").select("*").eq("company_id", prof.company_id).limit(1).maybeSingle(),
          supabase.from("shift_templates").select("*").eq("company_id", prof.company_id).limit(1).maybeSingle(),
        ]);

        if (brRes.data) {
          setExistingBranchId(brRes.data.id);
          setBranchName(brRes.data.name || "الفرع الرئيسي");
          if (brRes.data.lat) setLat(String(brRes.data.lat));
          if (brRes.data.lng) setLng(String(brRes.data.lng));
          if (brRes.data.radius_meters) setRadiusMeters(Number(brRes.data.radius_meters));
        }
        if (shRes.data) {
          setExistingShiftId(shRes.data.id);
          setShiftName(shRes.data.name || "الوردية الصباحية");
          if (shRes.data.shift1_start) setShiftStart(String(shRes.data.shift1_start).slice(0, 5));
          if (shRes.data.shift1_end) setShiftEnd(String(shRes.data.shift1_end).slice(0, 5));
          if (shRes.data.grace_minutes !== undefined) setGraceMinutes(Number(shRes.data.grace_minutes));
        }
      } catch (err) {
        console.error("Onboarding init error:", err);
      } finally {
        setLoading(false);
      }
    };
    init();
  }, []);

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !companyId) return;
    if (file.size > 2 * 1024 * 1024) {
      setErrorMsg(language === "ar" ? "الحد الأقصى لحجم الشعار 2 ميجابايت" : "Max logo size is 2MB");
      return;
    }
    setUploadingLogo(true);
    setErrorMsg(null);
    try {
      const ext = file.name.split(".").pop()?.toLowerCase() || "png";
      const filePath = `${companyId}/logo_${Date.now()}.${ext}`;
      const { error } = await supabase.storage
        .from("company-logos")
        .upload(filePath, file, { upsert: true, contentType: file.type });
      if (error) throw error;
      const { data: urlData } = supabase.storage.from("company-logos").getPublicUrl(filePath);
      setLogoUrl(urlData.publicUrl);
    } catch (err: any) {
      setErrorMsg(err?.message || "Logo upload failed");
    } finally {
      setUploadingLogo(false);
    }
  };

  const handleGetCurrentLocation = () => {
    if (!navigator.geolocation) {
      setErrorMsg(language === "ar" ? "المتصفح لا يدعم تحديد الموقع" : "Geolocation is not supported");
      return;
    }
    setGpsLoading(true);
    setErrorMsg(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLat(pos.coords.latitude.toFixed(6));
        setLng(pos.coords.longitude.toFixed(6));
        setGpsLoading(false);
      },
      (err) => {
        setErrorMsg(err.message || (language === "ar" ? "تعذر الحصول على الموقع" : "Failed to get location"));
        setGpsLoading(false);
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const saveCompanyIdentity = async (markCompleted: boolean) => {
    if (!companyId) return;
    const payload: Record<string, any> = {
      name: companyName.trim() || undefined,
      timezone,
      logo_url: logoUrl.trim() || null,
      primary_color: primaryColor,
      daily_required_hours: Number(dailyRequiredHours) > 0 ? Number(dailyRequiredHours) : 8,
    };
    if (markCompleted) {
      payload.onboarding_completed = true;
    }
    const { error } = await supabase.from("companies").update(payload).eq("id", companyId);
    if (error) throw error;
  };

  const saveBranchIfValid = async () => {
    if (!companyId || !branchName.trim()) return;
    const branchPayload = {
      company_id: companyId,
      name: branchName.trim(),
      lat: lat ? Number(lat) : null,
      lng: lng ? Number(lng) : null,
      radius_meters: Number(radiusMeters) || 100,
    };
    if (existingBranchId) {
      const { error } = await supabase.from("branches").update(branchPayload).eq("id", existingBranchId);
      if (error) throw error;
    } else {
      const { data, error } = await supabase.from("branches").insert(branchPayload).select("id").single();
      if (error) throw error;
      if (data?.id) setExistingBranchId(data.id);
    }
  };

  const saveDefaultShift = async () => {
    if (!companyId || !shiftName.trim()) return;
    const shiftPayload = {
      company_id: companyId,
      name: shiftName.trim(),
      is_dual_shift: false,
      shift1_start: shiftStart,
      shift1_end: shiftEnd,
      grace_minutes: Number(graceMinutes) || 15,
    };
    if (existingShiftId) {
      const { error } = await supabase.from("shift_templates").update(shiftPayload).eq("id", existingShiftId);
      if (error) throw error;
    } else {
      const { data, error } = await supabase.from("shift_templates").insert(shiftPayload).select("id").single();
      if (error) throw error;
      if (data?.id) setExistingShiftId(data.id);
    }
  };

  const handleSkipAll = async () => {
    if (!companyId) return;
    setSaving(true);
    setErrorMsg(null);
    try {
      await saveCompanyIdentity(true);
      if (step >= 3) await saveBranchIfValid();
      clearUserCache();
      router.push("/dashboard");
    } catch (err: any) {
      setErrorMsg(err?.message || "Failed to skip onboarding");
      setSaving(false);
    }
  };

  const handleNextStep = async () => {
    setErrorMsg(null);
    if (step === 1) {
      setStep(2);
      return;
    }
    if (step === 2) {
      if (!companyName.trim()) {
        setErrorMsg(language === "ar" ? "يرجى إدخال اسم المنشأة" : "Please enter company name");
        return;
      }
      setSaving(true);
      try {
        await saveCompanyIdentity(false);
        setStep(3);
      } catch (err: any) {
        setErrorMsg(err?.message || "Error saving company details");
      } finally {
        setSaving(false);
      }
      return;
    }
    if (step === 3) {
      setSaving(true);
      try {
        await saveBranchIfValid();
        setStep(4);
      } catch (err: any) {
        setErrorMsg(err?.message || "Error saving branch");
      } finally {
        setSaving(false);
      }
      return;
    }
    if (step === 4) {
      setSaving(true);
      try {
        await saveCompanyIdentity(true);
        await saveDefaultShift();
        triggerPushEvent({
          event: "onboarding_completed",
          title: "شركة جديدة أكملت الإعداد",
          body: `أكملت شركة "${companyName}" معالج الإعداد الأولي بنجاح.`,
          url: "/hq",
        });
        clearUserCache();
        router.push("/dashboard");
      } catch (err: any) {
        setErrorMsg(err?.message || "Error completing onboarding");
        setSaving(false);
      }
    }
  };

  if (loading) {
    return <AppSplashScreen language={language} />;
  }

  const stepsMeta = [
    { num: 1, labelAr: "الترحيب", labelEn: "Welcome" },
    { num: 2, labelAr: "الهوية", labelEn: "Identity" },
    { num: 3, labelAr: "الفرع الأول", labelEn: "Branch" },
    { num: 4, labelAr: "الدوام", labelEn: "Work Hours" },
  ];

  return (
    <div
      data-brand-themed="true"
      style={{ "--brand-primary": primaryColor } as React.CSSProperties}
      className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col font-cairo"
    >
      {/* Clean Minimal Header */}
      <header className="px-4 sm:px-8 py-4 flex items-center justify-between border-b border-slate-200 dark:border-slate-800 bg-white/80 dark:bg-slate-900/80 backdrop-blur-md">
        <YawmiLogo size="sm" showText={true} />
        <div className="flex items-center gap-2">
          <LanguageToggle />
          <ThemeToggle />
        </div>
      </header>

      {/* Main Centered Wizard */}
      <main className="flex-1 flex items-center justify-center p-4 sm:p-6">
        <div className="w-full max-w-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl shadow-xl overflow-hidden">
          {/* 4-Step Progress Indicator */}
          <div className="px-6 py-4 bg-slate-50/80 dark:bg-slate-950/60 border-b border-slate-100 dark:border-slate-800">
            <div className="flex items-center justify-between gap-2">
              {stepsMeta.map((s) => {
                const isDone = step > s.num;
                const isActive = step === s.num;
                return (
                  <div key={s.num} className="flex-1 flex flex-col items-center gap-1.5">
                    <div className="w-full flex items-center gap-1.5">
                      <div
                        style={
                          isDone || isActive
                            ? { backgroundColor: primaryColor, borderColor: primaryColor }
                            : undefined
                        }
                        className={`w-7 h-7 rounded-full border-2 flex items-center justify-center text-xs font-extrabold mx-auto transition ${
                          isDone || isActive
                            ? "text-white shadow-sm"
                            : "border-slate-200 dark:border-slate-700 text-slate-400 bg-white dark:bg-slate-900"
                        }`}
                      >
                        {isDone ? <Check className="w-3.5 h-3.5" /> : s.num}
                      </div>
                    </div>
                    <span
                      className={`text-[11px] font-bold ${
                        isActive ? "text-slate-900 dark:text-white" : "text-slate-400"
                      }`}
                    >
                      {language === "ar" ? s.labelAr : s.labelEn}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Card Content */}
          <div className="p-6 sm:p-8 space-y-6">
            {errorMsg && (
              <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs font-bold text-rose-700 dark:text-rose-300">
                {errorMsg}
              </div>
            )}

            {/* STEP 1: Welcome */}
            {step === 1 && (
              <div className="text-center space-y-5 py-2">
                <div className="flex justify-center">
                  <YawmiLogo size="lg" showText={false} />
                </div>
                <div className="space-y-2">
                  <span
                    className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold"
                    style={{ backgroundColor: `${primaryColor}15`, color: primaryColor }}
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>{language === "ar" ? "إعداد سريع في أقل من دقيقة" : "Quick Setup in Under 1 Minute"}</span>
                  </span>
                  <h1 className="text-2xl font-black text-slate-900 dark:text-white">
                    {language === "ar"
                      ? `مرحباً بك ${profile?.full_name || ""} في منشأة "${companyName}"`
                      : `Welcome ${profile?.full_name || ""} to "${companyName}"`}
                  </h1>
                  <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                    {language === "ar"
                      ? "دعنا نجهز الأساسيات لتبدأ فريقك بالتحضير فوراً:"
                      : "Let's configure the essentials so your team can start clocking in right away:"}
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-start text-xs pt-2">
                  <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-1.5">
                    <Building2 className="w-5 h-5" style={{ color: primaryColor }} />
                    <div className="font-extrabold">{language === "ar" ? "1. هوية المنشأة" : "1. Brand Identity"}</div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {language === "ar" ? "الشعار واللون الرسمي والمنطقة الزمنية." : "Logo, brand color, and timezone."}
                    </p>
                  </div>
                  <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-1.5">
                    <MapPin className="w-5 h-5" style={{ color: primaryColor }} />
                    <div className="font-extrabold">{language === "ar" ? "2. الفرع والـ GPS" : "2. Branch & GPS"}</div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {language === "ar" ? "تحديد موقع الفرع ونطاق السياج الجغرافي." : "Branch coordinates and geofence radius."}
                    </p>
                  </div>
                  <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-1.5">
                    <CalendarClock className="w-5 h-5" style={{ color: primaryColor }} />
                    <div className="font-extrabold">{language === "ar" ? "3. الدوام والوردية" : "3. Work Hours"}</div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {language === "ar" ? "ساعات العمل المطلوبة والوردية الافتراضية." : "Required daily hours and default shift."}
                    </p>
                  </div>
                </div>
              </div>
            )}

            {/* STEP 2: Company Identity & Theme */}
            {step === 2 && (
              <div className="space-y-4 text-xs">
                <div>
                  <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">
                    {language === "ar" ? "هوية وبيانات المنشأة" : "Company Identity & Theme"}
                  </h2>
                  <p className="text-slate-500 dark:text-slate-400">
                    {language === "ar" ? "اختر شعارك ولونك المفضل — يتغير التصميم مباشرة أمامك." : "Set your logo and brand color with live preview."}
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block font-bold mb-1.5">{language === "ar" ? "اسم المنشأة *" : "Company Name *"}</label>
                    <input
                      type="text"
                      value={companyName}
                      onChange={(e) => setCompanyName(e.target.value)}
                      className="w-full p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-bold"
                    />
                  </div>
                  <div>
                    <label className="block font-bold mb-1.5">{language === "ar" ? "المنطقة الزمنية" : "Timezone"}</label>
                    <select
                      value={timezone}
                      onChange={(e) => setTimezone(e.target.value)}
                      className="w-full p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-bold"
                    >
                      {TIMEZONES.map((tz) => (
                        <option key={tz.value} value={tz.value}>
                          {language === "ar" ? tz.labelAr : tz.labelEn}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Optional Logo Upload */}
                <div>
                  <label className="block font-bold mb-1.5">{language === "ar" ? "شعار الشركة (اختياري)" : "Company Logo (Optional)"}</label>
                  <div className="flex items-center gap-3">
                    <div className="w-14 h-14 rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 flex items-center justify-center overflow-hidden shrink-0">
                      {logoUrl ? <img src={logoUrl} alt="Logo" className="w-full h-full object-contain p-1" /> : <ImageIcon className="w-5 h-5 text-slate-400" />}
                    </div>
                    <label className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-bold cursor-pointer hover:bg-slate-200 dark:hover:bg-slate-700 transition">
                      {uploadingLogo ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                      <span>{language === "ar" ? "رفع شعار" : "Upload Logo"}</span>
                      <input type="file" accept="image/*" onChange={handleLogoUpload} className="hidden" />
                    </label>
                  </div>
                </div>

                {/* 10-Color Live Theme Picker */}
                <div>
                  <label className="block font-bold mb-2">{language === "ar" ? "لون المنشأة الرئيسي" : "Brand Theme Color"}</label>
                  <div className="flex items-center gap-2.5 flex-wrap">
                    {THEME_COLOR_PRESETS.map((preset) => (
                      <button
                        key={preset.hex}
                        type="button"
                        onClick={() => {
                          setPrimaryColor(preset.hex);
                          applyDynamicThemeColor(preset.hex);
                        }}
                        className={`w-8 h-8 rounded-full border-2 transition ${
                          primaryColor.toLowerCase() === preset.hex.toLowerCase()
                            ? "border-slate-900 dark:border-white scale-110 shadow-md"
                            : "border-transparent hover:scale-105"
                        }`}
                        style={{ backgroundColor: preset.hex }}
                        title={language === "ar" ? preset.nameAr : preset.nameEn}
                      />
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* STEP 3: First Branch & Geofence */}
            {step === 3 && (
              <div className="space-y-4 text-xs">
                <div>
                  <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">
                    {language === "ar" ? "الفرع الأول والنطاق الجغرافي" : "First Branch & Geofence"}
                  </h2>
                  <p className="text-slate-500 dark:text-slate-400">
                    {language === "ar" ? "حدد إحداثيات الفرع أو استخدم موقعك الحالي (يمكنك تعديله لاحقاً)." : "Set your branch coordinates or use current GPS location."}
                  </p>
                </div>

                <div>
                  <label className="block font-bold mb-1.5">{language === "ar" ? "اسم الفرع" : "Branch Name"}</label>
                  <input
                    type="text"
                    value={branchName}
                    onChange={(e) => setBranchName(e.target.value)}
                    className="w-full p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-bold"
                  />
                </div>

                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <button
                    type="button"
                    disabled={gpsLoading}
                    onClick={handleGetCurrentLocation}
                    style={{ backgroundColor: primaryColor }}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-white font-bold shadow-sm hover:opacity-95 disabled:opacity-60 transition"
                  >
                    {gpsLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Navigation className="w-3.5 h-3.5" />}
                    <span>{language === "ar" ? "تحديد موقعي الحالي" : "Use My Current Location"}</span>
                  </button>
                  <span className="text-[11px] text-slate-400">
                    {language === "ar" ? "السياج الجغرافي يضمن التحضير من داخل الفرع" : "Ensures employees punch in within range"}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-bold mb-1">Latitude</label>
                    <input
                      type="text"
                      value={lat}
                      onChange={(e) => setLat(e.target.value)}
                      className="w-full p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-mono"
                    />
                  </div>
                  <div>
                    <label className="block font-bold mb-1">Longitude</label>
                    <input
                      type="text"
                      value={lng}
                      onChange={(e) => setLng(e.target.value)}
                      className="w-full p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-mono"
                    />
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="font-bold">{language === "ar" ? "نصف قطر النطاق الجغرافي (متر)" : "Geofence Radius (meters)"}</label>
                    <span className="font-mono font-extrabold" style={{ color: primaryColor }}>{radiusMeters} m</span>
                  </div>
                  <input
                    type="range"
                    min={30}
                    max={500}
                    step={10}
                    value={radiusMeters}
                    onChange={(e) => setRadiusMeters(Number(e.target.value))}
                    className="w-full accent-indigo-600"
                  />
                </div>
              </div>
            )}

            {/* STEP 4: Work Hours & Default Shift */}
            {step === 4 && (
              <div className="space-y-4 text-xs">
                <div>
                  <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">
                    {language === "ar" ? "ساعات العمل والوردية الافتراضية" : "Work Hours & Default Shift"}
                  </h2>
                  <p className="text-slate-500 dark:text-slate-400">
                    {language === "ar" ? "حدد ساعات الدوام اليومية المطلوبة وموعد الوردية الأساسية." : "Configure daily required hours and default shift timing."}
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block font-bold mb-1.5">{language === "ar" ? "ساعات العمل اليومية المطلوبة" : "Daily Required Hours"}</label>
                    <input
                      type="number"
                      min={1}
                      max={24}
                      step={0.5}
                      value={dailyRequiredHours}
                      onChange={(e) => setDailyRequiredHours(Number(e.target.value))}
                      className="w-full p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-mono font-bold"
                    />
                  </div>
                  <div>
                    <label className="block font-bold mb-1.5">{language === "ar" ? "فترة السماح (دقائق)" : "Grace Period (mins)"}</label>
                    <input
                      type="number"
                      min={0}
                      max={120}
                      value={graceMinutes}
                      onChange={(e) => setGraceMinutes(Number(e.target.value))}
                      className="w-full p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-mono font-bold"
                    />
                  </div>
                </div>

                <div>
                  <label className="block font-bold mb-1.5">{language === "ar" ? "اسم الوردية" : "Shift Name"}</label>
                  <input
                    type="text"
                    value={shiftName}
                    onChange={(e) => setShiftName(e.target.value)}
                    className="w-full p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-bold"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3.5">
                  <div>
                    <label className="block font-bold mb-1.5">{language === "ar" ? "بداية الدوام" : "Start Time"}</label>
                    <input
                      type="time"
                      value={shiftStart}
                      onChange={(e) => setShiftStart(e.target.value)}
                      className="w-full p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-mono font-bold"
                    />
                  </div>
                  <div>
                    <label className="block font-bold mb-1.5">{language === "ar" ? "نهاية الدوام" : "End Time"}</label>
                    <input
                      type="time"
                      value={shiftEnd}
                      onChange={(e) => setShiftEnd(e.target.value)}
                      className="w-full p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-mono font-bold"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* Navigation Footer */}
            <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                {step > 1 && (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => setStep((prev) => (prev - 1) as any)}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition"
                  >
                    <ArrowBack className="w-4 h-4" />
                    <span>{language === "ar" ? "السابق" : "Back"}</span>
                  </button>
                )}
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleSkipAll}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl text-xs font-bold text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 transition"
                >
                  <SkipForward className="w-3.5 h-3.5" />
                  <span>
                    {step === 1
                      ? language === "ar"
                        ? "تخطي والانتقال للوحة التحكم"
                        : "Skip to Dashboard"
                      : language === "ar"
                      ? "تخطي"
                      : "Skip"}
                  </span>
                </button>
              </div>

              <button
                type="button"
                disabled={saving}
                onClick={handleNextStep}
                style={{ backgroundColor: primaryColor }}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-white text-xs sm:text-sm font-bold shadow-md hover:opacity-95 disabled:opacity-60 transition"
              >
                {saving && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>
                  {step === 1
                    ? language === "ar"
                      ? "ابدأ الإعداد"
                      : "Start Setup"
                    : step === 4
                    ? language === "ar"
                      ? "إنهاء والدخول للوحة التحكم"
                      : "Finish & Go to Dashboard"
                    : language === "ar"
                    ? "التالي"
                    : "Next"}
                </span>
                {step < 4 && <ArrowNext className="w-4 h-4" />}
              </button>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
