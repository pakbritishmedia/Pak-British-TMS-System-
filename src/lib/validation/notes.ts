import { z } from "zod";

export const noteSchema = z.object({
  id: z.uuid().optional().or(z.literal("").transform(() => undefined)),
  title: z.string().trim().min(1, "Write what the note is about").max(200, "Keep the title under 200 characters"),
  body: z.string().trim().max(5000, "Keep details under 5,000 characters").optional().transform((v) => v || null),
  noteDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a date"),
  noteTime: z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/, "Use a time like 09:30")
    .optional()
    .or(z.literal(""))
    .transform((v) => (v ? v.slice(0, 5) : null)),
  isShared: z.preprocess((v) => v === true || v === "on" || v === "true", z.boolean()),
});
export type NoteInput = z.input<typeof noteSchema>;

export type Note = {
  id: string;
  title: string;
  body: string | null;
  note_date: string;
  note_time: string | null;
  done: boolean;
  is_shared: boolean;
  updated_at: string;
};

export type SharedNote = {
  id: string;
  user_id: string;
  author: string;
  title: string;
  body: string | null;
  note_date: string;
  note_time: string | null;
  done: boolean;
  updated_at: string;
};

export type NoteRemark = { id: string; body: string; created_at: string; author_id: string; author: string };

export type TeamNote = {
  id: string;
  user_id: string;
  author: string;
  company_ids: string[];
  companies: string[];
  title: string;
  body: string | null;
  note_date: string;
  note_time: string | null;
  done: boolean;
  updated_at: string;
  edited_by_name: string | null;
  edited_at: string | null;
  remarks: NoteRemark[];
};

export const remarkSchema = z.object({
  noteId: z.uuid(),
  body: z.string().trim().min(1, "Write a remark").max(2000, "Keep the remark under 2,000 characters"),
});

export const adminNoteSchema = noteSchema.omit({ isShared: true }).extend({
  id: z.uuid(),
  done: z.preprocess((v) => v === true || v === "on" || v === "true", z.boolean()),
});
export type AdminNoteInput = z.input<typeof adminNoteSchema>;

export type Story = {
  id: string;
  user_id: string;
  author: string;
  caption: string | null;
  image_url: string | null;
  created_at: string;
  expires_at: string;
  /** "5m ago", worked out on the server. */
  ago: string;
};
