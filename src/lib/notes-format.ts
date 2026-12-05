/** Friendly labels for a note's date ("Today", "Tomorrow", "Mon 8 Dec") and time ("9:30 am"). */
export function formatNoteDay(date: string, today: string) {
  if (date === today) return "Today";
  const d = new Date(`${date}T00:00:00Z`);
  const t = new Date(`${today}T00:00:00Z`);
  const diff = Math.round((d.getTime() - t.getTime()) / 86_400_000);
  if (diff === 1) return "Tomorrow";
  if (diff === -1) return "Yesterday";
  return new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC", ...(d.getUTCFullYear() !== t.getUTCFullYear() ? { year: "numeric" } : {}) }).format(d);
}

export function formatNoteTime(time: string | null) {
  if (!time) return null;
  const [h, m] = time.split(":").map(Number);
  return new Intl.DateTimeFormat("en-GB", { hour: "numeric", minute: "2-digit", hour12: true, timeZone: "UTC" }).format(new Date(Date.UTC(2000, 0, 1, h, m)));
}
