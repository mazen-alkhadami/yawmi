/**
 * Returns the YYYY-MM-DD date string in the Asia/Riyadh timezone (UTC+3),
 * ensuring check-ins between 00:00 and 02:59 KSA do not collide with the previous UTC day.
 */
export function getRiyadhDateString(date: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Riyadh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

/**
 * Returns the current date string and time parts in Asia/Riyadh (UTC+3).
 */
export function getRiyadhTimeParts(date: Date = new Date()): {
  dateStr: string;
  hours: number;
  minutes: number;
  totalMinutes: number;
} {
  const dateStr = getRiyadhDateString(date);
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Riyadh",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(date);

  const hours = Number(parts.find((p) => p.type === "hour")?.value || 0) % 24;
  const minutes = Number(parts.find((p) => p.type === "minute")?.value || 0);
  return {
    dateStr,
    hours,
    minutes,
    totalMinutes: hours * 60 + minutes,
  };
}

/**
 * Parses "HH:MM" or "HH:MM:SS" into minutes since midnight (0..1439).
 */
export function parseTimeToMinutes(timeStr?: string | null): number | null {
  if (!timeStr) return null;
  const parts = timeStr.split(":");
  if (parts.length < 2) return null;
  const h = Number(parts[0]);
  const m = Number(parts[1]);
  if (Number.isNaN(h) || Number.isNaN(m)) return null;
  return h * 60 + m;
}

/**
 * Formats minutes since midnight (wrapping cleanly around 24h) as "HH:MM".
 */
export function formatMinutesToHHMM(totalMinutes: number): string {
  const wrapped = ((Math.round(totalMinutes) % 1440) + 1440) % 1440;
  const h = Math.floor(wrapped / 60);
  const m = wrapped % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

/**
 * Validates whether an employee is allowed to check in right now (Asia/Riyadh).
 * Check-in is allowed ONLY within 60 minutes before shift_start_time (and during the shift).
 */
export function getEarlyCheckinStatus(
  shiftStartStr?: string | null,
  shiftEndStr?: string | null,
  now: Date = new Date()
): { allowed: boolean; opensAt?: string } {
  const startMins = parseTimeToMinutes(shiftStartStr);
  if (startMins === null) return { allowed: true };

  const { totalMinutes: nowMins } = getRiyadhTimeParts(now);
  const endMins = parseTimeToMinutes(shiftEndStr);
  const earliestMins = startMins - 60;
  const opensAt = formatMinutesToHHMM(earliestMins);

  // Overnight shift (e.g. 22:00 -> 06:00)
  if (endMins !== null && endMins <= startMins) {
    const openWrapped = ((earliestMins % 1440) + 1440) % 1440;
    const isDuringShift = nowMins >= startMins || nowMins <= endMins;
    const isInEarlyWindow =
      earliestMins >= 0
        ? nowMins >= openWrapped && nowMins < startMins
        : nowMins >= openWrapped || nowMins < startMins;

    if (!isDuringShift && !isInEarlyWindow) {
      return { allowed: false, opensAt };
    }
    return { allowed: true };
  }

  // Standard daytime shift
  if (earliestMins >= 0) {
    if (nowMins < earliestMins) {
      return { allowed: false, opensAt };
    }
    return { allowed: true };
  }

  // Daytime shift starting between 00:00 and 00:59 (window opens previous evening)
  const openWrapped = 1440 + earliestMins;
  const isDuringOrAfterStart = nowMins >= startMins && (endMins === null || nowMins <= endMins);
  const isInEarlyWindow = nowMins >= openWrapped || nowMins < startMins;
  if (!isDuringOrAfterStart && !isInEarlyWindow) {
    return { allowed: false, opensAt };
  }
  return { allowed: true };
}
