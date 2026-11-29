export type PlanTier = "starter" | "pro" | "enterprise";

export type PlanFeatureKey =
  | "export_reports"
  | "multi_shifts_grace"
  | "supervisor_portal"
  | "requests_workflow"
  | "month_lock"
  | "custom_branding"
  | "device_binding_audit";

export interface PlanFeatureMeta {
  titleAr: string;
  descriptionAr: string;
  requiredPlan: "pro" | "enterprise";
  requiredPlanNameAr: string;
}

const FEATURE_META: Record<PlanFeatureKey, PlanFeatureMeta> = {
  export_reports: {
    titleAr: "تصدير تقارير إكسل و PDF",
    descriptionAr: "تصدير كشوفات الحضور الشهرية بصيغة Excel (UTF-8) وطباعة تقارير PDF الرسمية.",
    requiredPlan: "pro",
    requiredPlanNameAr: "الباقة المتقدمة",
  },
  multi_shifts_grace: {
    titleAr: "الورديات المتعددة وفترة السماح",
    descriptionAr: "إضافة عدة ورديات وتخصيص دقائق السماح الأسبوعية لكل وردية.",
    requiredPlan: "pro",
    requiredPlanNameAr: "الباقة المتقدمة",
  },
  supervisor_portal: {
    titleAr: "بوابة مشرفي الفروع",
    descriptionAr: "تعيين مشرفي فروع بصلاحيات مخصصة والوصول إلى بوابة المشرف المستقلة.",
    requiredPlan: "pro",
    requiredPlanNameAr: "الباقة المتقدمة",
  },
  requests_workflow: {
    titleAr: "إدارة الطلبات والإجازات والعمل الإضافي",
    descriptionAr: "مراجعة واعتماد طلبات الإجازات والاستئذان والتعديل اليدوي والعمل الإضافي.",
    requiredPlan: "pro",
    requiredPlanNameAr: "الباقة المتقدمة",
  },
  month_lock: {
    titleAr: "إغلاق وقفل الشهور المالي",
    descriptionAr: "إغلاق وقفل مسير الحضور الشهري لمنع أي تعديلات بعد اعتماد الرواتب.",
    requiredPlan: "enterprise",
    requiredPlanNameAr: "باقة المنشآت الكبرى",
  },
  custom_branding: {
    titleAr: "تخصيص الهوية والشعار المؤسسي",
    descriptionAr: "تخصيص شعار الشركة وألوان الهوية المؤسسية وبيانات المنشأة الرسمية.",
    requiredPlan: "enterprise",
    requiredPlanNameAr: "باقة المنشآت الكبرى",
  },
  device_binding_audit: {
    titleAr: "التحكم في ربط الأجهزة وسجل التدقيق المتقدم",
    descriptionAr: "إدارة فك ارتباط أجهزة الموظفين والوصول الكامل إلى سجل التدقيق الأمني.",
    requiredPlan: "enterprise",
    requiredPlanNameAr: "باقة المنشآت الكبرى",
  },
};

const TIER_RANK: Record<PlanTier, number> = {
  starter: 0,
  pro: 1,
  enterprise: 2,
};

export function normalizePlanTier(plan?: string | null): PlanTier {
  const clean = (plan || "").trim().toLowerCase();
  if (clean === "enterprise" || clean === "business") return "enterprise";
  if (clean === "pro") return "pro";
  return "starter";
}

export function getRequiredPlan(feature: PlanFeatureKey): "pro" | "enterprise" {
  return FEATURE_META[feature].requiredPlan;
}

export function hasFeature(plan: string | null | undefined, feature: PlanFeatureKey): boolean {
  const tier = normalizePlanTier(plan);
  const required = getRequiredPlan(feature);
  return TIER_RANK[tier] >= TIER_RANK[required];
}

export function getFeatureMetadata(feature: PlanFeatureKey): PlanFeatureMeta {
  return FEATURE_META[feature];
}
