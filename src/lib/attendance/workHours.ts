export interface WorkDaySummary {
  shiftDate: string;
  workedMinutes: number;
  isFullDay: boolean;
  overtimeMinutes: number;
}

export interface AggregatedWorkHours {
  fullDays: number;
  totalWorkedMinutes: number;
  totalOvertimeMinutes: number;
  byDate: Record<string, WorkDaySummary>;
}

/**
 * Clamps an ISO check-in timestamp to the shift start time on `shiftDate` (Asia/Riyadh UTC+3)
 * so early arrival minutes before `shiftStartTime` are never counted as regular worked minutes.
 */
function getEffectiveStartMs(
  shiftDate: string,
  checkInIso: string,
  shiftStartTime?: string | null
): number {
  const checkInMs = new Date(checkInIso).getTime();
  if (!shiftStartTime) return checkInMs;

  const parts = shiftStartTime.split(":");
  if (parts.length < 2) return checkInMs;
  const hh = parts[0].padStart(2, "0");
  const mm = parts[1].padStart(2, "0");
  const shiftStartMs = new Date(`${shiftDate}T${hh}:${mm}:00+03:00`).getTime();
  if (Number.isNaN(shiftStartMs)) return checkInMs;

  return Math.max(checkInMs, shiftStartMs);
}

/**
 * Aggregates worked minutes per shift_date across single or split shifts.
 * - Early check-in minutes before `shiftStartTime` are clamped and never counted.
 * - Overtime is NEVER awarded automatically from worked hours; only explicitly
 *   approved overtime (`overtime_approved === true`) is counted.
 */
export function calculateWorkHoursAndOvertime(
  logs: Array<{
    shift_date?: string | null;
    status?: string | null;
    check_in_at?: string | null;
    check_out_at?: string | null;
    overtime_minutes?: number | null;
    overtime_approved?: boolean | null;
    shift_start_time?: string | null;
  }>,
  requiredDailyHours: number = 8,
  defaultShiftStartTime?: string | null
): AggregatedWorkHours {
  const requiredMins = Math.max(1, Math.round((Number(requiredDailyHours) || 8) * 60));
  const grouped: Record<string, { worked: number; approvedOt: number; hasPresence: boolean }> = {};

  for (const log of logs) {
    if (!log.shift_date || log.status === "absent") continue;
    if (!grouped[log.shift_date]) {
      grouped[log.shift_date] = { worked: 0, approvedOt: 0, hasPresence: false };
    }
    if (log.check_in_at) {
      grouped[log.shift_date].hasPresence = true;
    }
    if (log.check_in_at && log.check_out_at) {
      const effectiveStartMs = getEffectiveStartMs(
        log.shift_date,
        log.check_in_at,
        log.shift_start_time ?? defaultShiftStartTime
      );
      const checkOutMs = new Date(log.check_out_at).getTime();
      const diffMs = checkOutMs - effectiveStartMs;
      if (diffMs > 0) {
        grouped[log.shift_date].worked += Math.round(diffMs / 60000);
      }
    }
    if (log.overtime_approved && log.overtime_minutes && log.overtime_minutes > 0) {
      grouped[log.shift_date].approvedOt += log.overtime_minutes;
    }
  }

  let fullDays = 0;
  let totalWorkedMinutes = 0;
  let totalOvertimeMinutes = 0;
  const byDate: Record<string, WorkDaySummary> = {};

  for (const [shiftDate, day] of Object.entries(grouped)) {
    const isFullDay = day.worked >= requiredMins;
    if (isFullDay) fullDays += 1;

    const overtimeMinutes = day.approvedOt;

    totalWorkedMinutes += day.worked;
    totalOvertimeMinutes += overtimeMinutes;
    byDate[shiftDate] = {
      shiftDate,
      workedMinutes: day.worked,
      isFullDay,
      overtimeMinutes,
    };
  }

  return { fullDays, totalWorkedMinutes, totalOvertimeMinutes, byDate };
}

export function formatMinutesAsHoursMins(totalMinutes: number, lang: "ar" | "en" = "ar"): string {
  const mins = Math.max(0, Math.round(totalMinutes));
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h === 0) return lang === "ar" ? `${m} د` : `${m}m`;
  if (m === 0) return lang === "ar" ? `${h} س` : `${h}h`;
  return lang === "ar" ? `${h} س ${m} د` : `${h}h ${m}m`;
}

export interface TimeBalanceSummary {
  lateMinutes: number;
  earlyLeaveMinutes: number;
  totalNegativeMinutes: number;
  approvedOvertimeMinutes: number;
  netBalanceMinutes: number;
}

/**
 * Computes the unified +/- time balance:
 * - Negative (-): late check-in (past grace) + early check-out before shiftEndTime (Asia/Riyadh)
 * - Positive (+): ONLY explicitly approved overtime_minutes (overtime_approved === true)
 * - Net Balance: approvedOvertimeMinutes - (lateMinutes + earlyLeaveMinutes)
 */
export function calculateTimeBalance(
  logs: Array<{
    shift_date?: string | null;
    status?: string | null;
    check_in_at?: string | null;
    check_out_at?: string | null;
    late_minutes?: number | null;
    overtime_minutes?: number | null;
    overtime_approved?: boolean | null;
  }>,
  shiftEndTime?: string | null
): TimeBalanceSummary {
  let lateMinutes = 0;
  let earlyLeaveMinutes = 0;
  let approvedOvertimeMinutes = 0;

  let endHH = "";
  let endMM = "";
  if (shiftEndTime) {
    const parts = shiftEndTime.split(":");
    if (parts.length >= 2) {
      endHH = parts[0].padStart(2, "0");
      endMM = parts[1].padStart(2, "0");
    }
  }

  for (const log of logs) {
    if (!log.shift_date || log.status === "absent") continue;

    if (log.late_minutes && log.late_minutes > 0) {
      lateMinutes += Math.round(log.late_minutes);
    }

    if (endHH && endMM && log.check_out_at && log.check_in_at) {
      const shiftEndMs = new Date(`${log.shift_date}T${endHH}:${endMM}:00+03:00`).getTime();
      const checkOutMs = new Date(log.check_out_at).getTime();
      const checkInMs = new Date(log.check_in_at).getTime();
      if (!Number.isNaN(shiftEndMs) && checkOutMs > checkInMs && checkOutMs < shiftEndMs) {
        earlyLeaveMinutes += Math.round((shiftEndMs - checkOutMs) / 60000);
      }
    }

    if (log.overtime_approved && log.overtime_minutes && log.overtime_minutes > 0) {
      approvedOvertimeMinutes += Math.round(log.overtime_minutes);
    }
  }

  const totalNegativeMinutes = lateMinutes + earlyLeaveMinutes;
  const netBalanceMinutes = approvedOvertimeMinutes - totalNegativeMinutes;

  return {
    lateMinutes,
    earlyLeaveMinutes,
    totalNegativeMinutes,
    approvedOvertimeMinutes,
    netBalanceMinutes,
  };
}

export function formatSignedMinutes(minutes: number, lang: "ar" | "en" = "ar"): string {
  const rounded = Math.round(minutes);
  if (rounded === 0) return lang === "ar" ? "0 د" : "0m";
  const sign = rounded > 0 ? "+" : "-";
  return `${sign}${formatMinutesAsHoursMins(Math.abs(rounded), lang)}`;
}
