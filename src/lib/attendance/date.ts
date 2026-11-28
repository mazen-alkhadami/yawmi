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
