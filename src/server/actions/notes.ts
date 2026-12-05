"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/auth/context";
import { createClient } from "@/lib/supabase/server";
import { noteSchema } from "@/lib/validation/notes";
import { friendlyError, type ActionResult } from "../action-result";

// Notes belong to the signed-in person only; row-level security enforces it in the database.

function refresh() {
  revalidatePath("/notes");
  revalidatePath("/", "layout");
}

export async function saveNote(input: unknown): Promise<ActionResult> {
  await requireUser();
  const parsed = noteSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the note." };
  const v = parsed.data;
  const row = { title: v.title, body: v.body, note_date: v.noteDate, note_time: v.noteTime, is_shared: v.isShared };
  const supabase = await createClient();
  const { error } = v.id
    ? await supabase.from("personal_notes").update(row).eq("id", v.id)
    : await supabase.from("personal_notes").insert(row);
  if (error) return { ok: false, error: friendlyError(error) };
  refresh();
  return { ok: true, message: v.id ? "Note updated." : "Note added." };
}

const idSchema = z.uuid();

export async function setNoteDone(id: unknown, done: unknown): Promise<ActionResult> {
  await requireUser();
  const parsedId = idSchema.safeParse(id);
  if (!parsedId.success || typeof done !== "boolean") return { ok: false, error: "Note not found." };
  const supabase = await createClient();
  const { error } = await supabase.from("personal_notes").update({ done }).eq("id", parsedId.data);
  if (error) return { ok: false, error: friendlyError(error) };
  refresh();
  return { ok: true };
}

export async function setNoteShared(id: unknown, shared: unknown): Promise<ActionResult> {
  await requireUser();
  const parsedId = idSchema.safeParse(id);
  if (!parsedId.success || typeof shared !== "boolean") return { ok: false, error: "Note not found." };
  const supabase = await createClient();
  const { error } = await supabase.from("personal_notes").update({ is_shared: shared }).eq("id", parsedId.data);
  if (error) return { ok: false, error: friendlyError(error) };
  refresh();
  return { ok: true, message: shared ? "Shared with your colleagues." : "Now private." };
}

export async function deleteNote(id: unknown): Promise<ActionResult> {
  await requireUser();
  const parsedId = idSchema.safeParse(id);
  if (!parsedId.success) return { ok: false, error: "Note not found." };
  const supabase = await createClient();
  const { error } = await supabase.from("personal_notes").delete().eq("id", parsedId.data);
  if (error) return { ok: false, error: friendlyError(error) };
  refresh();
  return { ok: true, message: "Note deleted." };
}
