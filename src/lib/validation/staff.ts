export const WEEK_DAYS = [
  { value: 1, short: "Mon" },
  { value: 2, short: "Tue" },
  { value: 3, short: "Wed" },
  { value: 4, short: "Thu" },
  { value: 5, short: "Fri" },
  { value: 6, short: "Sat" },
  { value: 7, short: "Sun" },
] as const;

export function daysText(days: number[] | null | undefined) {
  if (!days?.length) return "No days";
  const sorted = [...days].sort();
  if (sorted.join() === "1,2,3,4,5,6") return "Mon to Sat";
  if (sorted.join() === "1,2,3,4,5") return "Mon to Fri";
  if (sorted.length === 7) return "Every day";
  return sorted.map((d) => WEEK_DAYS[d - 1]?.short).join(", ");
}

/** "09:00:00" -> "09:00" */
export const hhmm = (t: string | null | undefined) => (t ? t.slice(0, 5) : "");

export type AttendanceStatus = "open" | "submitted" | "approved" | "flagged";
export const ATTENDANCE_LABELS: Record<AttendanceStatus, string> = {
  open: "Checked in",
  submitted: "Waiting for review",
  approved: "Approved",
  flagged: "Flagged",
};
export const ATTENDANCE_TONES: Record<AttendanceStatus, "neutral" | "info" | "success" | "danger"> = {
  open: "info",
  submitted: "neutral",
  approved: "success",
  flagged: "danger",
};

export const TICKET_CATEGORIES = ["it", "hr", "payroll", "facilities", "work", "other"] as const;
export type TicketCategory = (typeof TICKET_CATEGORIES)[number];
export const TICKET_CATEGORY_LABELS: Record<TicketCategory, string> = {
  it: "IT and equipment",
  hr: "HR",
  payroll: "Salary and payroll",
  facilities: "Office and facilities",
  work: "Work and tasks",
  other: "Something else",
};

export type TicketStatus = "open" | "in_progress" | "resolved" | "closed";
export const TICKET_STATUS_LABELS: Record<TicketStatus, string> = {
  open: "Open",
  in_progress: "In progress",
  resolved: "Resolved",
  closed: "Closed",
};
export const TICKET_STATUS_TONES: Record<TicketStatus, "info" | "warning" | "success" | "neutral"> = {
  open: "info",
  in_progress: "warning",
  resolved: "success",
  closed: "neutral",
};

export const minutesText = (m: number | null | undefined) =>
  m == null ? "—" : m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")} min`;
