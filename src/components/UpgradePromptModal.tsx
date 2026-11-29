"use client";

import React from "react";
import { useRouter } from "next/navigation";
import { Crown, Lock, Sparkles, X, ArrowLeft } from "lucide-react";
import { getFeatureMetadata, PlanFeatureKey } from "@/lib/planFeatures";

export interface UpgradeModalPayload {
  feature?: PlanFeatureKey;
  titleAr?: string;
  descriptionAr?: string;
  requiredPlan?: "pro" | "enterprise";
}

interface UpgradePromptModalProps {
  isOpen: boolean;
  onClose: () => void;
  payload: UpgradeModalPayload | null;
}

export function UpgradePromptModal({ isOpen, onClose, payload }: UpgradePromptModalProps) {
  const router = useRouter();

  if (!isOpen || !payload) return null;

  const meta = payload.feature ? getFeatureMetadata(payload.feature) : null;
  const requiredPlan = payload.requiredPlan || meta?.requiredPlan || "pro";
  const requiredPlanNameAr =
    requiredPlan === "enterprise" ? "باقة المنشآت الكبرى" : "الباقة المتقدمة";
  const titleAr = payload.titleAr || meta?.titleAr || "ميزة متقدمة";
  const descriptionAr =
    payload.descriptionAr ||
    `هذه الميزة متاحة ضمن ${requiredPlanNameAr}. قم بترقية باقتك الآن لتفعيلها فوراً.`;

  const handleUpgrade = () => {
    onClose();
    router.push(`/dashboard/settings?tab=billing&upgrade=${requiredPlan}`);
  };

  return (
    <div
      dir="rtl"
      className="fixed inset-0 z-[110] bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4 font-cairo"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-md rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden animate-fade-in-up">
        <div className="bg-gradient-to-l from-indigo-600 via-purple-600 to-indigo-700 p-6 text-white relative">
          <button
            type="button"
            onClick={onClose}
            className="absolute top-4 left-4 p-1.5 rounded-full bg-white/15 hover:bg-white/25 text-white transition"
            aria-label="إغلاق"
          >
            <X className="w-4 h-4" />
          </button>

          <div className="w-12 h-12 rounded-2xl bg-white/20 backdrop-blur-sm flex items-center justify-center mb-3 shadow-inner">
            <Crown className="w-6 h-6 text-amber-300" />
          </div>
          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/15 text-[11px] font-bold mb-2">
            <Lock className="w-3 h-3" />
            <span>{requiredPlanNameAr}</span>
          </div>
          <h3 className="text-lg font-extrabold leading-snug">{titleAr}</h3>
        </div>

        <div className="p-6 space-y-5">
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed font-medium">
            {descriptionAr}
          </p>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
            <button
              type="button"
              onClick={handleUpgrade}
              className="flex-1 py-3 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs sm:text-sm font-bold shadow-md shadow-indigo-600/20 flex items-center justify-center gap-2 transition"
            >
              <Sparkles className="w-4 h-4 text-amber-300" />
              <span>ترقية الباقة الآن</span>
              <ArrowLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="py-3 px-4 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-xs sm:text-sm font-bold transition"
            >
              إغلاق
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
