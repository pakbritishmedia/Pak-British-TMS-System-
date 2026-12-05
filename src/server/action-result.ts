import "server-only";

export type ActionResult<T = undefined> = { ok: true; data?: T; message?: string } | { ok: false; error: string };

/** Turns a Postgres/PostgREST error into a message fit for the person who triggered it. */
export function friendlyError(error: { message?: string; code?: string } | null | undefined, fallback = "Something went wrong. Please try again.") {
  if (!error) return fallback;
  if (error.code === "23505") return "That value is already in use.";
  if (error.code === "42501" || error.code === "22023") return error.message ?? fallback;
  if (error.message?.includes("row-level security")) return "You do not have permission to do that.";
  return error.message ?? fallback;
}
