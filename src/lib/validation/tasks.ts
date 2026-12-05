import { z } from "zod";

export const TASK_PRIORITIES = ["low", "medium", "high", "urgent"] as const;
export type TaskPriority = (typeof TASK_PRIORITIES)[number];
export const PRIORITY_LABELS: Record<TaskPriority, string> = { low: "Low", medium: "Medium", high: "High", urgent: "Urgent" };

export const TASK_STATUSES = ["todo", "in_progress", "blocked", "submitted", "changes_requested", "completed", "cancelled"] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];
export const STATUS_LABELS: Record<TaskStatus, string> = {
  todo: "To do",
  in_progress: "In progress",
  blocked: "Blocked",
  submitted: "Awaiting review",
  changes_requested: "Changes requested",
  completed: "Completed",
  cancelled: "Cancelled",
};
export const STATUS_TONES: Record<TaskStatus, "neutral" | "info" | "warning" | "success" | "danger"> = {
  todo: "neutral",
  in_progress: "info",
  blocked: "danger",
  submitted: "warning",
  changes_requested: "warning",
  completed: "success",
  cancelled: "neutral",
};
export const PRIORITY_TONES: Record<TaskPriority, "neutral" | "info" | "warning" | "danger"> = {
  low: "neutral",
  medium: "info",
  high: "warning",
  urgent: "danger",
};

export const MAX_TASK_FILE_BYTES = 10 * 1024 * 1024;

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => (v ? v : undefined));

/** Due dates are entered in Pakistan time (UTC+05:00, no daylight saving). */
const localDateTime = z
  .string()
  .optional()
  .transform((v) => (v ? v : undefined))
  .pipe(z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, "Use a valid date and time").optional());

export const taskSchema = z.object({
  companyId: z.uuid("Choose a company"),
  departmentId: z
    .string()
    .optional()
    .transform((v) => (v ? v : undefined))
    .pipe(z.uuid().optional()),
  title: z.string().trim().min(2, "Give the task a title").max(200),
  description: optionalText(10000),
  priority: z.enum(TASK_PRIORITIES),
  dueAt: localDateTime,
  assignees: z.array(z.uuid()).max(50, "Assign at most 50 people").default([]),
});
export type TaskInput = z.input<typeof taskSchema>;

export const taskUpdateSchema = taskSchema.omit({ companyId: true, departmentId: true }).extend({ taskId: z.uuid() });
export type TaskUpdateInput = z.input<typeof taskUpdateSchema>;

export const statusChangeSchema = z.object({
  taskId: z.uuid(),
  status: z.enum(TASK_STATUSES),
  note: optionalText(1000),
});

export const commentSchema = z.object({ taskId: z.uuid(), body: z.string().trim().min(1, "Write a comment").max(5000) });

/** "2026-12-06T17:00" in Pakistan time to an ISO timestamp. */
export function pktToIso(local: string | undefined) {
  return local ? new Date(`${local}:00+05:00`).toISOString() : null;
}

/** ISO timestamp to the value of a datetime-local input, in Pakistan time. */
export function isoToPkt(iso: string | null | undefined) {
  if (!iso) return "";
  return new Date(new Date(iso).getTime() + 5 * 3600_000).toISOString().slice(0, 16);
}
