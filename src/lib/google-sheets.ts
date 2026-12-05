import "server-only";
import { createSign } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Attendance mirror in Google Sheets, written with a Google service account.
 * The credentials stay on the server (Vercel environment variables); the sheet
 * must be shared with the service account's email as an editor.
 * Only work data is written: no CNIC numbers, documents or file links.
 */

const TAB = "Attendance";
const DAYS_KEPT = 120;

export function googleCredentialsPresent() {
  return Boolean(process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL && process.env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY);
}

function b64url(input: string | Buffer) {
  return Buffer.from(input).toString("base64").replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
}

async function accessToken(): Promise<string> {
  const email = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL as string;
  // Vercel stores multi-line keys with literal "\n"; restore real newlines.
  const key = (process.env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY as string).replace(/\\n/g, "\n");
  const now = Math.floor(Date.now() / 1000);
  const header = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claims = b64url(
    JSON.stringify({
      iss: email,
      scope: "https://www.googleapis.com/auth/spreadsheets",
      aud: "https://oauth2.googleapis.com/token",
      iat: now,
      exp: now + 3600,
    }),
  );
  const signer = createSign("RSA-SHA256");
  signer.update(`${header}.${claims}`);
  const jwt = `${header}.${claims}.${b64url(signer.sign(key))}`;
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: jwt }),
  });
  const body = (await res.json()) as { access_token?: string; error_description?: string; error?: string };
  if (!res.ok || !body.access_token) throw new Error(body.error_description ?? body.error ?? `token request failed (${res.status})`);
  return body.access_token;
}

async function sheets(token: string, path: string, init: RequestInit = {}) {
  const res = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${path}`, {
    ...init,
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json", ...(init.headers ?? {}) },
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
    throw new Error(body.error?.message ?? `Sheets API returned ${res.status}`);
  }
  return res.json();
}

const fmtTime = (v: string | null) =>
  v ? new Intl.DateTimeFormat("en-GB", { timeStyle: "short", timeZone: "Asia/Karachi" }).format(new Date(v)) : "";
const fmtMinutes = (m: number | null) => (m == null ? "" : `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}`);

type Row = {
  work_date: string;
  check_in_at: string;
  check_out_at: string | null;
  worked_minutes: number | null;
  late_minutes: number;
  status: string;
  behaviour_rating: number | null;
  review_note: string | null;
  check_in_note: string | null;
  check_out_note: string | null;
  user_id: string;
  reviewed_by: string | null;
};

export type SyncResult = { ran: true; rows: number } | { ran: false; reason: string };

/** Rewrites the Attendance tab with the last 120 days. Safe to call often. */
export async function syncAttendanceSheet(): Promise<SyncResult> {
  if (!googleCredentialsPresent()) return { ran: false, reason: "Google service account credentials are not set on the server." };
  const db = createAdminClient();
  const { data: settings } = await db.from("app_settings").select("google_sheet_id, google_sync_enabled").maybeSingle();
  const sheetId = settings?.google_sheet_id || process.env.GOOGLE_SHEETS_SPREADSHEET_ID;
  if (!settings?.google_sync_enabled) return { ran: false, reason: "Google Sheet sync is turned off in Settings." };
  if (!sheetId) return { ran: false, reason: "No Google Sheet ID is set in Settings." };

  const since = new Date(Date.now() - DAYS_KEPT * 86_400_000).toISOString().slice(0, 10);
  const { data, error } = await db
    .from("attendance_days")
    .select("work_date, check_in_at, check_out_at, worked_minutes, late_minutes, status, behaviour_rating, review_note, check_in_note, check_out_note, user_id, reviewed_by")
    .gte("work_date", since)
    .order("work_date", { ascending: false })
    .limit(20000);
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as Row[];

  const ids = [...new Set(rows.flatMap((r) => [r.user_id, r.reviewed_by]).filter(Boolean))] as string[];
  const [people, positions] = await Promise.all([
    ids.length ? db.from("profiles").select("id, full_name, employee_code, email").in("id", ids) : Promise.resolve({ data: [] }),
    ids.length
      ? db.from("company_assignments").select("user_id, designation, companies(name)").in("user_id", ids).eq("status", "active")
      : Promise.resolve({ data: [] }),
  ]);
  const person = new Map(((people.data ?? []) as { id: string; full_name: string; employee_code: string | null; email: string }[]).map((p) => [p.id, p]));
  const roleText = new Map<string, string[]>();
  for (const p of (positions.data ?? []) as unknown as { user_id: string; designation: string | null; companies: { name: string } | null }[]) {
    const list = roleText.get(p.user_id) ?? [];
    list.push([p.designation, p.companies?.name].filter(Boolean).join(" at "));
    roleText.set(p.user_id, list);
  }

  const values = [
    ["Date", "Employee ID", "Name", "Email", "Positions", "Check in", "Check out", "Hours worked", "Minutes late", "Status", "Behaviour (1-5)", "Reviewed by", "Review note", "Check-in note", "Check-out note"],
    ...rows.map((r) => {
      const p = person.get(r.user_id);
      return [
        r.work_date,
        p?.employee_code ?? "",
        p?.full_name ?? "",
        p?.email ?? "",
        (roleText.get(r.user_id) ?? []).join("; "),
        fmtTime(r.check_in_at),
        fmtTime(r.check_out_at),
        fmtMinutes(r.worked_minutes),
        r.late_minutes,
        r.status,
        r.behaviour_rating ?? "",
        r.reviewed_by ? person.get(r.reviewed_by)?.full_name ?? "" : "",
        r.review_note ?? "",
        r.check_in_note ?? "",
        r.check_out_note ?? "",
      ];
    }),
  ];

  const token = await accessToken();
  const meta = (await sheets(token, `${sheetId}?fields=sheets.properties.title`)) as { sheets?: { properties: { title: string } }[] };
  if (!meta.sheets?.some((s) => s.properties.title === TAB)) {
    await sheets(token, `${sheetId}:batchUpdate`, {
      method: "POST",
      body: JSON.stringify({ requests: [{ addSheet: { properties: { title: TAB, gridProperties: { frozenRowCount: 1 } } } }] }),
    });
  }
  await sheets(token, `${sheetId}/values/${encodeURIComponent(`${TAB}!A:O`)}:clear`, { method: "POST", body: "{}" });
  await sheets(token, `${sheetId}/values/${encodeURIComponent(`${TAB}!A1`)}?valueInputOption=RAW`, {
    method: "PUT",
    body: JSON.stringify({ values }),
  });
  return { ran: true, rows: rows.length };
}
