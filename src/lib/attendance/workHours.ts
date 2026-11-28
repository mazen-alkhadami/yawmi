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
 * Aggregates worked minutes per shift_date across single or split shifts.
 * A day counts as a Full Shift / Full Day when total worked minutes >= requiredHours * 60.
 * Minutes beyond requiredHours * 60 (or recorded overtime_minutes when check_out_at is absent) count as Overtime.
 */
export function calculateWorkHoursAndOvertime(
  logs: Array<{
    shift_date?: string | null;
    status?: string | null;
    check_in_at?: string | null;
    check_out_at?: string | null;
    overtime_minutes?: number | null;
    overtime_approved?: boolean | null;
  }>,
  requiredDailyHours: number = 8
): AggregatedWorkHours {
  const requiredMins = Math.max(1, Math.round((Number(requiredDailyHours) || 8) * 60));
  const grouped: Record<string, { worked: number; fallbackOt: number; hasPresence: boolean }> = {};

  for (const log of logs) {
    if (!log.shift_date || log.status === "absent") continue;
    if (!grouped[log.shift_date]) {
      grouped[log.shift_date] = { worked: 0, fallbackOt: 0, hasPresence: false };
    }
    if (log.check_in_at) {
      grouped[log.shift_date].hasPresence = true;
    }
    if (log.check_in_at && log.check_out_at) {
      const diffMs = new Date(log.check_out_at).getTime() - new Date(log.check_in_at).getTime();
      if (diffMs > 0) {
        grouped[log.shift_date].worked += Math.round(diffMs / 60000);
      }
    } else if (log.overtime_minutes && log.overtime_minutes > 0) {
      grouped[log.shift_date].fallbackOt += log.overtime_minutes;
    }
  }

  let fullDays = 0;
  let totalWorkedMinutes = 0;
  let totalOvertimeMinutes = 0;
  const byDate: Record<string, WorkDaySummary> = {};

  for (const [shiftDate, day] of Object.entries(grouped)) {
    const isFullDay = day.worked >= requiredMins;
    if (isFullDay) fullDays += 1;

    const overtimeMinutes =
      day.worked > requiredMins ? day.worked - requiredMins : day.fallbackOt;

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
