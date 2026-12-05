import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { asUser, backend, createTestDb, createUser, type Db } from "./harness";

let db: Db;
const u: Record<string, string> = {};
const c: Record<string, string> = {};

const allDays = "{1,2,3,4,5,6,7}";
const save = (actor: string, args: unknown[]) =>
  asUser<{ id: string }>(
    db,
    actor,
    `select save_assignment($1, $2, $3, $4, $5, $6, $7, $8::time, $9::time, $10::smallint[], $11::smallint) as id`,
    args,
  );

beforeAll(async () => {
  db = await createTestDb();
  u.super = await createUser(db, "owner@test.local", ["super_admin"]);
  u.adminA = await createUser(db, "admin.a@test.local", ["admin"]);
  u.adminB = await createUser(db, "admin.b@test.local", ["admin"]);
  u.lead = await createUser(db, "lead@test.local", ["employee"]);
  u.emp = await createUser(db, "emp@test.local", ["employee", "hr"]);
  u.other = await createUser(db, "other@test.local", ["employee"]);
  c.A = (await backend<{ id: string }>(db, `insert into companies (name) values ('A') returning id`)).rows[0].id;
  c.B = (await backend<{ id: string }>(db, `insert into companies (name) values ('B') returning id`)).rows[0].id;
  await backend(db, `insert into admin_assignments (admin_id, company_id) values ($1, $2), ($3, $4)`, [u.adminA, c.A, u.adminB, c.B]);
  await backend(db, `insert into company_assignments (user_id, company_id, is_primary) values ($1, $2, true), ($3, $2, true), ($4, $5, true)`, [
    u.lead, c.A, u.other, u.adminB, c.B,
  ]);
  await backend(db, `delete from company_assignments where user_id = $1`, [u.adminB]);
  await backend(db, `insert into company_assignments (user_id, company_id, is_primary) values ($1, $2, true)`, [u.other, c.B]).catch(() => undefined);
});

afterAll(async () => {
  await db?.close();
});

describe("positions in several companies", () => {
  it("lets one person hold two positions in two companies", async () => {
    await save(u.adminA, [null, u.emp, c.A, null, "HR Officer", true, u.lead, "09:00", "17:00", allDays, 15]);
    await save(u.adminB, [null, u.emp, c.B, null, "Developer", false, null, "14:00", "20:00", "{1,2,3,4,5}", 10]);
    const { rows } = await backend(db, `select company_id, designation, is_primary from company_assignments where user_id = $1 and status = 'active' order by designation`, [u.emp]);
    expect(rows).toHaveLength(2);
    expect(rows.filter((r) => r.is_primary)).toHaveLength(1);
  });

  it("allows two positions in one company but not the same one twice", async () => {
    const r = await save(u.adminA, [null, u.emp, c.A, null, "Developer", false, null, null, null, allDays, 15]);
    await expect(save(u.adminA, [null, u.emp, c.A, null, "developer", false, null, null, null, allDays, 15])).rejects.toThrow(/duplicate|unique/i);
    await asUser(db, u.adminA, `select end_assignment($1)`, [r.rows[0].id]);
  });

  it("keeps admins to their own companies and away from their own positions", async () => {
    await expect(save(u.adminA, [null, u.emp, c.B, null, "X", false, null, null, null, allDays, 15])).rejects.toThrow(/cannot place/);
    await expect(save(u.emp, [null, u.emp, c.A, null, "Y", false, null, null, null, allDays, 15])).rejects.toThrow(/cannot place/);
  });

  it("moves the primary flag when the primary position ends", async () => {
    const { rows } = await backend<{ id: string }>(db, `select id from company_assignments where user_id = $1 and is_primary and status = 'active'`, [u.emp]);
    await asUser(db, u.super, `select end_assignment($1)`, [rows[0].id]);
    const left = await backend(db, `select is_primary from company_assignments where user_id = $1 and status = 'active'`, [u.emp]);
    expect(left.rows).toEqual([{ is_primary: true }]);
    await expect(
      backend<{ id: string }>(db, `select id from company_assignments where user_id = $1 and status = 'active'`, [u.emp]).then((r) =>
        asUser(db, u.super, `select end_assignment($1)`, [r.rows[0].id]),
      ),
    ).rejects.toThrow(/only position/);
    await save(u.adminA, [null, u.emp, c.A, null, "HR Officer", false, u.lead, "00:00", "23:59", allDays, 15]);
  });

  it("lets a senior see the people who report to them", async () => {
    const seen = await asUser(db, u.lead, `select id from profiles where id = $1`, [u.emp]);
    expect(seen.rows).toHaveLength(1);
    const notSeen = await asUser(db, u.other, `select id from profiles where id = $1`, [u.emp]);
    expect(notSeen.rows).toHaveLength(0);
  });
});

describe("attendance", () => {
  let day = "";
  it("checks in once a day and records lateness against working hours", async () => {
    const { rows } = await asUser(db, u.emp, `select * from check_in('On site')`);
    day = rows[0].id;
    expect(rows[0].status).toBe("open");
    expect(rows[0].late_minutes).toBeGreaterThanOrEqual(0);
    await expect(asUser(db, u.emp, `select check_in()`)).rejects.toThrow(/already checked in/);
  });

  it("submits the day on check-out and tells the senior", async () => {
    const { rows } = await asUser(db, u.emp, `select * from check_out('Done')`);
    expect(rows[0].status).toBe("submitted");
    const n = await backend(db, `select count(*)::int as n from notifications where user_id = $1 and kind = 'attendance_review'`, [u.lead]);
    expect(n.rows[0].n).toBe(1);
  });

  it("lets the senior review with a behaviour rating, and nobody else", async () => {
    await expect(asUser(db, u.other, `select review_attendance($1, 'approved', 5::smallint)`, [day])).rejects.toThrow(/cannot review/);
    await expect(asUser(db, u.emp, `select review_attendance($1, 'approved', 5::smallint)`, [day])).rejects.toThrow(/cannot review/);
    await expect(asUser(db, u.lead, `select review_attendance($1, 'flagged', 2::smallint)`, [day])).rejects.toThrow(/Add a note/);
    await asUser(db, u.lead, `select review_attendance($1, 'approved', 4::smallint, 'Good day')`, [day]);
    const r = await backend(db, `select status, behaviour_rating from attendance_days where id = $1`, [day]);
    expect(r.rows[0]).toEqual({ status: "approved", behaviour_rating: 4 });
  });

  it("cannot be written directly", async () => {
    await expect(asUser(db, u.emp, `update attendance_days set late_minutes = 0`)).rejects.toThrow(/permission denied/);
  });

  it("auto-approves when the review is turned off", async () => {
    await asUser(db, u.super, `select update_app_settings('{"attendance_review_required": false}'::jsonb)`);
    await asUser(db, u.other, `select check_in()`);
    const { rows } = await asUser(db, u.other, `select status from check_out()`);
    expect(rows[0].status).toBe("approved");
    await asUser(db, u.super, `select update_app_settings('{"attendance_review_required": true}'::jsonb)`);
  });
});

describe("tasks, ratings and performance", () => {
  let task = "";
  it("only a Super Admin assigns tasks to an Admin", async () => {
    await expect(asUser(db, u.adminB, `select create_task($1, 'Audit', null, 'medium', null, $2)`, [c.B, [u.adminB]])).rejects.toThrow(/Only a Super Admin/);
    const { rows } = await asUser<{ id: string }>(db, u.super, `select create_task($1, 'Audit', null, 'medium', null, $2) as id`, [c.B, [u.adminB]]);
    // The admin works on it but cannot edit or approve their own task.
    await expect(asUser(db, u.adminB, `select update_task($1, 'Audit 2', null, 'medium', null, null)`, [rows[0].id])).rejects.toThrow(/Only an admin/);
    await asUser(db, u.adminB, `select change_task_status($1, 'submitted')`, [rows[0].id]);
    await expect(asUser(db, u.adminB, `select change_task_status($1, 'completed')`, [rows[0].id])).rejects.toThrow(/cannot move/);
  });

  it("lets HR staff with a position be assigned tasks", async () => {
    const { rows } = await asUser<{ id: string }>(db, u.adminA, `select create_task($1, 'Hiring plan', null, 'high', now() + interval '1 day', $2) as id`, [c.A, [u.emp]]);
    task = rows[0].id;
  });

  it("requires a rating when approving, then records it", async () => {
    await asUser(db, u.emp, `select change_task_status($1, 'submitted')`, [task]);
    await expect(asUser(db, u.adminA, `select approve_task($1)`, [task])).rejects.toThrow(/rating/);
    await asUser(db, u.adminA, `select approve_task($1, 5::smallint, 'Great work')`, [task]);
    const r = await backend(db, `select status, rating from tasks where id = $1`, [task]);
    expect(r.rows[0]).toEqual({ status: "completed", rating: 5 });
  });

  it("summarises performance by week for people who may see it", async () => {
    const { rows } = await asUser(db, u.lead, `select * from performance_summary($1, 4)`, [u.emp]);
    expect(rows).toHaveLength(4);
    const last = rows[rows.length - 1];
    expect(last.tasks_completed).toBe(1);
    expect(Number(last.avg_task_rating)).toBe(5);
    expect(last.days_present).toBe(1);
    await expect(asUser(db, u.other, `select * from performance_summary($1)`, [u.emp])).rejects.toThrow(/cannot view/);
  });
});

describe("settings", () => {
  it("only a Super Admin changes system settings", async () => {
    await expect(asUser(db, u.adminA, `select update_app_settings('{"task_rating_required": false}'::jsonb)`)).rejects.toThrow(/Only a Super Admin/);
    await asUser(db, u.super, `select update_app_settings('{"default_work_start": "10:00", "default_work_days": [1,2,3]}'::jsonb)`);
    const { rows } = await asUser(db, u.emp, `select default_work_start, default_work_days from app_settings`);
    expect(rows[0]).toEqual({ default_work_start: "10:00:00", default_work_days: [1, 2, 3] });
  });

  it("lets an admin set their own company's hours only", async () => {
    await asUser(db, u.adminA, `select update_company_settings($1, '08:00', '16:00', '{1,2,3,4,5}', 5::smallint, $2)`, [c.A, u.lead]);
    await expect(asUser(db, u.adminA, `select update_company_settings($1, '08:00', '16:00', '{1}', 5::smallint, null)`, [c.B])).rejects.toThrow(/cannot change/);
  });

  it("lets an admin edit their employees when allowed, but not change status", async () => {
    const edit = (actor: string, status: string | null) =>
      asUser(db, actor, `select admin_update_person($1, 'Other Person', 'other@test.local', null, null, null, $2::account_status)`, [u.other, status]);
    await edit(u.adminA, null);
    await expect(edit(u.adminA, "suspended")).rejects.toThrow(/account status/);
    await expect(asUser(db, u.adminA, `select admin_update_person($1, 'Admin B', 'admin.b@test.local')`, [u.adminB])).rejects.toThrow(/Admins can only edit employees/);
    await asUser(db, u.super, `select update_app_settings('{"admin_can_edit_employees": false}'::jsonb)`);
    await expect(edit(u.adminA, null)).rejects.toThrow(/Only a Super Admin/);
  });
});

describe("tickets", () => {
  let ticket = "";
  it("anyone raises a ticket and the company's admins hear about it", async () => {
    const { rows } = await asUser<{ id: string }>(db, u.other, `select create_ticket('it', 'Laptop broken', 'Screen is cracked', 'high', $1) as id`, [c.A]);
    ticket = rows[0].id;
    const n = await backend(db, `select user_id from notifications where kind = 'ticket.new' order by user_id`);
    expect(n.rows.map((r) => r.user_id).sort()).toEqual([u.adminA, u.super].sort());
  });

  it("is visible to the raiser, the company's admins and Super Admin only", async () => {
    for (const who of [u.other, u.adminA, u.super]) {
      expect((await asUser(db, who, `select id from tickets where id = $1`, [ticket])).rows).toHaveLength(1);
    }
    for (const who of [u.emp, u.lead, u.adminB]) {
      expect((await asUser(db, who, `select id from tickets where id = $1`, [ticket])).rows).toHaveLength(0);
    }
  });

  it("handlers reply and resolve; the raiser can only close", async () => {
    await asUser(db, u.adminA, `select reply_ticket($1, 'Bring it to IT')`, [ticket]);
    await expect(asUser(db, u.other, `select set_ticket_status($1, 'resolved')`, [ticket])).rejects.toThrow(/cannot change/);
    await asUser(db, u.adminA, `select set_ticket_status($1, 'resolved')`, [ticket]);
    await asUser(db, u.other, `select set_ticket_status($1, 'closed')`, [ticket]);
    await expect(asUser(db, u.other, `select reply_ticket($1, 'Thanks')`, [ticket])).rejects.toThrow(/closed/);
    await expect(asUser(db, u.lead, `select reply_ticket($1, 'Hi')`, [ticket])).rejects.toThrow(/cannot reply/);
  });
});
