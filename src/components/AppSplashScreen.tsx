"use client";

import React from "react";
import { YawmiLogo } from "@/components/yawmi-logo";

interface AppSplashScreenProps {
  subtitleAr?: string;
  subtitleEn?: string;
  language?: "ar" | "en";
}

export function AppSplashScreen({
  subtitleAr = "نظام الحضور والانصراف الذكي",
  subtitleEn = "Smart Workforce Attendance Platform",
  language = "ar",
}: AppSplashScreenProps) {
  return (
    <div className="min-h-screen bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col items-center justify-center p-6 relative font-cairo select-none">
      <div className="flex flex-col items-center gap-4 text-center max-w-xs w-full animate-fade-in-up">
        <YawmiLogo size="lg" showText={false} />
        <div className="space-y-1">
          <h1 className="text-2xl font-black tracking-tight text-slate-900 dark:text-white">
            يَومي | Yawmi
          </h1>
          <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            {language === "ar" ? subtitleAr : subtitleEn}
          </p>
        </div>

        {/* Slim Animated Loading Bar */}
        <div className="w-40 h-1 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden mt-2">
          <div className="h-full w-1/2 rounded-full bg-indigo-600 animate-pulse" />
        </div>
      </div>

      {/* Subtle Version Label */}
      <span className="absolute bottom-5 end-5 text-[11px] font-mono font-semibold text-slate-400 dark:text-slate-600">
        Yawmi v2.0
      </span>
    </div>
  );
}
