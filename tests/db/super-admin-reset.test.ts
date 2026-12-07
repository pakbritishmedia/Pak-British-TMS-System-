import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { asAnon, asUser, backend, createTestDb, createUser, type Db } from "./harness";

let db: Db;
const u: Record<string, string> = {};
const c: Record<string, string> = {};
const count = async (sql: string, params: unknown[] = []) => Number((await backend<{ n: string }>(db, `select count(*) as n from ${sql}`, params)).rows[0].n);

async function seedWork(owner: string, worker: string, company: string, tag: string) {
  const t = (await backend<{ id: string }>(db, `insert into tasks (company_id, title, created_by) values ($1, $2, $3) returning id`, [company, `Task ${tag}`, owner])).rows[0].id;
  await backend(db, `insert into task_assignees (task_id, user_id) values ($1, $2)`, [t, worker]);
  await backend(db, `insert into task_comments (task_id, author_id, body) values ($1, $2, 'hi')`, [t, worker]);
  await backend(db, `insert into task_attachments (task_id, uploaded_by, storage_path, file_name, mime_type, size_bytes) values ($1, $2, $3, 'f.pdf', 'application/pdf', 10)`, [t, worker, `${t}/${tag}.pdf`]);
  await backend(db, `insert into attendance_days (user_id, work_date) values ($1, current_date - $2::int)`, [worker, tag.length]);
  await backend(db, `insert into tickets (raised_by, company_id, category, subject, description) values ($1, $2, 'it', 'Laptop', 'Broken screen')`, [worker, company]);
  await backend(db, `insert into personal_notes (user_id, title, note_date) values ($1, 'Plan', current_date)`, [worker]);
  await backend(db, `insert into notifications (user_id, kind, title) values ($1, 'x', 'Hello')`, [worker]);
  return t;
}

beforeAll(async () => {
  db = await createTestDb();
  u.super = await createUser(db, "owner@test.local", ["super_admin"]);
  u.super2 = await createUser(db, "owner2@test.local", ["super_admin"]);
  u.admin = await createUser(db, "admin@test.local", ["admin"]);
  u.emp = await createUser(db, "emp@test.local", ["employee"]);
  u.emp2 = await createUser(db, "emp2@test.local", ["employee"]);
  c.A = (await backend<{ id: string }>(db, `insert into companies (name, created_by) values ('A', $1) returning id`, [u.admin])).rows[0].id;
  await backend(db, `insert into departments (company_id, name) values ($1, 'Sales')`, [c.A]);
  await backend(db, `insert into admin_assignments (admin_id, company_id) values ($1, $2)`, [u.admin, c.A]);
  await backend(db, `insert into company_assignments (user_id, company_id, is_primary) values ($1, $2, true), ($3, $2, true), ($4, $2, true)`, [u.emp, c.A, u.emp2, u.super2]);
  await backend(db, `insert into employee_employment (user_id, primary_company_id, created_by) values ($1, $2, $3), ($4, $2, $3)`, [u.emp, c.A, u.admin, u.super2]);
  await backend(db, `update profiles set created_by = $1 where id = $2`, [u.admin, u.super2]);
  await backend(db, `update app_settings set default_grace_minutes = 40, updated_by = $1`, [u.admin]);
  await seedWork(u.admin, u.emp, c.A, "one");
  await seedWork(u.emp, u.emp2, c.A, "two");
  await backend(db, `insert into app_pins (user_id, pin_hash) values ($1, 'x')`, [u.emp]);
  await backend(db, `insert into push_subscriptions (user_id, endpoint, p256dh, auth) values ($1, 'https://push.example/1', repeat('k', 30), 'authauth')`, [u.emp]);
  await backend(db, `insert into auth.sessions (user_id) values ($1), ($2)`, [u.emp, u.emp2]);
});

afterAll(async () => {
  await db?.close();
});

describe("Super Admin only", () => {
  it("refuses everyone else, including signed-out visitors", async () => {
    for (const who of [u.admin, u.emp]) {
      await expect(asUser(db, who, `select super_admin_factory_reset('RESET EVERYTHING')`)).rejects.toThrow(/Only a Super Admin/);
      await expect(asUser(db, who, `select super_admin_reset_person($1, 'emp2@test.local')`, [u.emp2])).rejects.toThrow(/Only a Super Admin/);
      await expect(asUser(db, who, `select super_admin_delete_task(gen_random_uuid())`)).rejects.toThrow(/Only a Super Admin/);
      await expect(asUser(db, who, `select super_admin_delete_attendance(gen_random_uuid())`)).rejects.toThrow(/Only a Super Admin/);
    }
    await expect(asAnon(db, `select super_admin_factory_reset('RESET EVERYTHING')`)).rejects.toThrow(/permission denied/);
    await expect(asUser(db, u.super, `select private.detach_people(array[$1::uuid])`, [u.emp])).rejects.toThrow(/permission denied/);
    expect(await count(`tasks`)).toBe(2);
  });

  it("needs the typed confirmation", async () => {
    await expect(asUser(db, u.super, `select super_admin_factory_reset('reset')`)).rejects.toThrow(/RESET EVERYTHING/);
    await expect(asUser(db, u.super, `select super_admin_reset_person($1, 'someone@else')`, [u.emp])).rejects.toThrow(/email address/);
    await expect(asUser(db, u.super, `select super_admin_reset_person($1, 'owner@test.local')`, [u.super])).rejects.toThrow(/your own account/);
  });
});

describe("super_admin_reset_person", () => {
  it("clears login state and the person's work data, leaving others' work", async () => {
    const res = (await asUser<{ r: { counts: Record<string, number>; files: Record<string, string[]>; email: string } }>(
      db, u.super, `select super_admin_reset_person($1, ' EMP@test.local ') as r`, [u.emp],
    )).rows[0].r;
    expect(res.email).toBe("emp@test.local");
    expect(res.counts).toMatchObject({ tasks_created: 1, tasks_assigned: 1, attendance_days: 1, tickets: 1, notes: 1 });
    // their own attachment on the admin's task, and the attachment on the task they created
    expect(res.files["task-attachments"]).toHaveLength(2);

    expect(await count(`tasks where created_by = $1`, [u.emp])).toBe(0);
    expect(await count(`task_assignees where user_id = $1`, [u.emp])).toBe(0);
    expect(await count(`task_comments where author_id = $1`, [u.emp])).toBe(0);
    for (const t of ["attendance_days", "personal_notes", "notifications", "app_pins", "push_subscriptions"]) {
      expect(await count(`${t} where user_id = $1`, [u.emp])).toBe(0);
    }
    expect(await count(`tickets where raised_by = $1`, [u.emp])).toBe(0);
    expect(await count(`auth.sessions where user_id = $1`, [u.emp])).toBe(0);
    // the account itself stays
    expect(await count(`profiles where id = $1`, [u.emp])).toBe(1);
    // the admin's task survives without them; the other employee's data is untouched
    expect(await count(`tasks`)).toBe(1);
    expect(await count(`attendance_days where user_id = $1`, [u.emp2])).toBe(1);
    expect(await count(`auth.sessions where user_id = $1`, [u.emp2])).toBe(1);
    expect(await count(`audit_logs where action = 'profiles.reset' and actor_id = $1`, [u.super])).toBe(1);
  });
});

describe("single records", () => {
  it("lets a Super Admin correct and delete an attendance day", async () => {
    const id = (await backend<{ id: string }>(db, `select id from attendance_days where user_id = $1`, [u.emp2])).rows[0].id;
    await expect(asUser(db, u.super, `select super_admin_edit_attendance($1, now(), now() - interval '1 hour', 'approved')`, [id])).rejects.toThrow(/after check-in/);
    await asUser(db, u.super, `select super_admin_edit_attendance($1, '2026-12-01 09:00+05', '2026-12-01 17:30+05', 'approved', 'Fixed by owner')`, [id]);
    const row = (await backend(db, `select worked_minutes, status, reviewed_by, review_note from attendance_days where id = $1`, [id])).rows[0];
    expect(row).toEqual({ worked_minutes: 510, status: "approved", reviewed_by: u.super, review_note: "Fixed by owner" });
    await asUser(db, u.super, `select super_admin_delete_attendance($1)`, [id]);
    expect(await count(`attendance_days where id = $1`, [id])).toBe(0);
  });

  it("lets a Super Admin delete a task for good", async () => {
    const t = (await backend<{ id: string }>(db, `insert into tasks (company_id, title, created_by) values ($1, 'Temp', $2) returning id`, [c.A, u.admin])).rows[0].id;
    await asUser(db, u.super, `select super_admin_delete_task($1)`, [t]);
    expect(await count(`tasks where id = $1`, [t])).toBe(0);
    await expect(asUser(db, u.super, `select super_admin_delete_task($1)`, [t])).rejects.toThrow(/not found/);
  });
});

describe("super_admin_factory_reset", () => {
  it("leaves only the Super Admins, with default settings and the audit log intact", async () => {
    const auditBefore = await count(`audit_logs`);
    const res = (await asUser<{ r: { counts: Record<string, number>; files: Record<string, string[]> } }>(
      db, u.super, `select super_admin_factory_reset('RESET EVERYTHING') as r`,
    )).rows[0].r;
    expect(res.counts).toMatchObject({ people: 3, companies: 1 });

    expect((await backend(db, `select id from profiles order by email`)).rows.map((r) => r.id)).toEqual([u.super2, u.super]);
    expect(await count(`auth.users`)).toBe(2);
    expect(await count(`user_roles where role <> 'super_admin'`)).toBe(0);
    for (const t of ["companies", "departments", "tasks", "task_assignees", "attendance_days", "tickets", "personal_notes", "notifications", "company_assignments", "admin_assignments"]) {
      expect(await count(t), t).toBe(0);
    }
    // the second Super Admin keeps their account, minus links to deleted people and companies
    const s2 = (await backend(db, `select p.created_by, e.primary_company_id from profiles p join employee_employment e on e.user_id = p.id where p.id = $1`, [u.super2])).rows[0];
    expect(s2).toEqual({ created_by: null, primary_company_id: null });
    const settings = (await backend(db, `select default_grace_minutes, updated_by from app_settings`)).rows;
    expect(settings).toEqual([{ default_grace_minutes: 15, updated_by: null }]);
    expect(await count(`audit_logs`)).toBeGreaterThan(auditBefore);
    expect(await count(`audit_logs where action = 'system.factory_reset'`)).toBe(1);
    // the reset caller can still sign in and use the app
    expect((await asUser(db, u.super, `select (get_my_context() ->> 'enabled')::boolean as ok`)).rows[0].ok).toBe(true);
  });
});
