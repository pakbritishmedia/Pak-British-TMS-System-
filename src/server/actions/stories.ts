"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/auth/context";
import { createClient } from "@/lib/supabase/server";
import { friendlyError, type ActionResult } from "../action-result";

// Row-level security checks who may post, see and remove stories; see the status_stories migration.

const storySchema = z
  .object({
    caption: z.string().trim().max(500, "Keep the caption under 500 characters").optional().transform((v) => v || null),
    imagePath: z.string().max(300).regex(/^[0-9a-f-]{36}\/[0-9a-f-]{36}\.(jpg|jpeg|png|webp|gif)$/i, "Upload the photo again").optional().or(z.literal("")).transform((v) => v || null),
  })
  .refine((v) => v.caption || v.imagePath, { message: "Add a photo or write something" });

export async function createStory(input: unknown): Promise<ActionResult> {
  const ctx = await requireUser();
  const parsed = storySchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the story." };
  if (parsed.data.imagePath && !parsed.data.imagePath.startsWith(`${ctx.userId}/`)) return { ok: false, error: "Upload the photo again." };
  const supabase = await createClient();
  const { error } = await supabase.from("status_stories").insert({ caption: parsed.data.caption, image_path: parsed.data.imagePath });
  if (error) return { ok: false, error: friendlyError(error) };
  revalidatePath("/team-notes");
  return { ok: true, message: "Story posted for 24 hours." };
}

export async function deleteStory(id: unknown): Promise<ActionResult> {
  await requireUser();
  const parsed = z.uuid().safeParse(id);
  if (!parsed.success) return { ok: false, error: "Story not found." };
  const supabase = await createClient();
  const { data, error } = await supabase.from("status_stories").delete().eq("id", parsed.data).select("image_path");
  if (error) return { ok: false, error: friendlyError(error) };
  if (!data?.length) return { ok: false, error: "You can't remove this story." };
  const path = data[0].image_path as string | null;
  if (path) await supabase.storage.from("status-stories").remove([path]);
  revalidatePath("/team-notes");
  return { ok: true, message: "Story removed." };
}
