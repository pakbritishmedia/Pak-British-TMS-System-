import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { asUser, backend, createTestDb, createUser, type Db } from "./harness";

let db: Db;
const u: Record<string, string> = {};
const c: Record<string, string> = {};
let task = "";

const place = (user: string, company: string, dept: string | null = null) =>
  backend(db, `insert into company_assignments (user_id, company_id, department_id) values ($1, $2, $3)`, [user, company, dept]);
const status = async (id: string) => (await backend(db, `select status from tasks where id = $1`, [id])).rows[0].status;

beforeAll(async () => {
  db = await createTestDb();
  u.super = await createUser(db, "owner@test.local", ["super_admin"]);
  u.adminA = await createUser(db, "admin.a@test.local", ["admin"]);
  u.adminDept = await createUser(db, "admin.dept@test.local", ["admin"]);
  u.adminB = await createUser(db, "admin.b@test.local", ["admin"]);
  u.hrA = await createUser(db, "hr.a@test.local", ["hr"]);
  u.hrB = await createUser(db, "hr.b@test.local", ["hr"]);
  u.emp1 = await createUser(db, "emp1@test.local", ["employee"]);
  u.emp2 = await createUser(db, "emp2@test.local", ["employee"]);
  u.empB = await createUser(db, "empb@test.local", ["employee"]);
  c.A = (await backend<{ id: string }>(db, `insert into companies (name) values ('A') returning id`)).rows[0].id;
  c.B = (await backend<{ id: string }>(db, `insert into companies (name) values ('B') returning id`)).rows[0].id;
  c.salesA = (await backend<{ id: string }>(db, `insert into departments (company_id, name) values ($1, 'Sales') returning id`, [c.A])).rows[0].id;
  await backend(db, `insert into admin_assignments (admin_id, company_id) values ($1, $2), ($3, $4)`, [u.adminA, c.A, u.adminB, c.B]);
  await backend(db, `insert into admin_assignments (admin_id, company_id, department_id) values ($1, $2, $3)`, [u.adminDept, c.A, c.salesA]);
  await backend(db, `insert into hr_assignments (hr_id, company_id) values ($1, $2), ($3, $4)`, [u.hrA, c.A, u.hrB, c.B]);
  await place(u.emp1, c.A, c.salesA);
  await place(u.emp2, c.A);
  await place(u.empB, c.B);
});

afterAll(async () => {
  await db?.close();
});

describe("creating tasks", () => {
  it("lets a company admin create and assign a task", async () => {
    const { rows } = await asUser<{ id: string }>(db, u.adminA,
      `select create_task($1, 'Prepare report', 'Monthly numbers', 'high', now() + interval '2 days', $2) as id`, [c.A, [u.emp1, u.emp2]]);
    task = rows[0].id;
    const a = await backend(db, `select user_id from task_assignees where task_id = $1 order by user_id`, [task]);
    expect(a.rows).toHaveLength(2);
    const n = await backend(db, `select count(*)::int as n from notifications where kind = 'task.assigned'`);
    expect(n.rows[0].n).toBe(2);
  });

  it("refuses assignees from another company and admins of other companies", async () => {
    await expect(asUser(db, u.adminA, `select create_task($1, 'Xx', null, 'low', null, $2)`, [c.A, [u.empB]])).rejects.toThrow(/active employee of this company/);
    await expect(asUser(db, u.adminB, `select create_task($1, 'Xx')`, [c.A])).rejects.toThrow(/cannot create tasks/);
    await expect(asUser(db, u.emp1, `select create_task($1, 'Xx')`, [c.A])).rejects.toThrow(/cannot create tasks/);
    await expect(asUser(db, u.hrA, `select create_task($1, 'Xx')`, [c.A])).rejects.toThrow(/cannot create tasks/);
  });

  it("keeps a department admin inside their department", async () => {
    await expect(asUser(db, u.adminDept, `select create_task($1, 'Xx')`, [c.A])).rejects.toThrow(/cannot create tasks/);
    await asUser(db, u.adminDept, `select create_task($1, 'Call leads', null, 'medium', null, $2, $3)`, [c.A, [u.emp1], c.salesA]);
    await expect(asUser(db, u.adminDept, `select create_task($1, 'Yy', null, 'medium', null, $2, $3)`, [c.A, [u.emp2], c.salesA])).rejects.toThrow(/active employee/);
  });
});

describe("visibility", () => {
  it("shows a task to its assignees, company admins and company HR only", async () => {
    const seen = async (who: string) => (await asUser(db, who, `select id from tasks where id = $1`, [task])).rowCount;
    expect(await seen(u.emp1)).toBe(1);
    expect(await seen(u.adminA)).toBe(1);
    expect(await seen(u.hrA)).toBe(1);
    expect(await seen(u.super)).toBe(1);
    expect(await seen(u.empB)).toBe(0);
    expect(await seen(u.adminB)).toBe(0);
    expect(await seen(u.hrB)).toBe(0);
  });

  it("gives participants the names of people on the task, and outsiders nothing", async () => {
    const mine = await asUser(db, u.emp1, `select user_id from task_people($1)`, [task]);
    expect(mine.rows.map((r) => r.user_id).sort()).toEqual([u.adminA, u.emp1, u.emp2].sort());
    expect((await asUser(db, u.empB, `select * from task_people($1)`, [task])).rowCount).toBe(0);
  });

  it("blocks direct writes to task tables", async () => {
    await expect(asUser(db, u.adminA, `update tasks set status = 'completed' where id = $1`, [task])).rejects.toThrow(/permission denied/);
    await expect(asUser(db, u.emp1, `insert into task_comments (task_id, author_id, body) values ($1, $2, 'hi')`, [task, u.emp1])).rejects.toThrow(/permission denied/);
  });
});

describe("status workflow", () => {
  it("lets an assignee start, block and submit", async () => {
    await asUser(db, u.emp1, `select change_task_status($1, 'in_progress')`, [task]);
    await expect(asUser(db, u.emp1, `select change_task_status($1, 'blocked')`, [task])).rejects.toThrow(/what is blocking/);
    await asUser(db, u.emp1, `select change_task_status($1, 'submitted')`, [task]);
    expect(await status(task)).toBe("submitted");
    const n = await backend(db, `select count(*)::int as n from notifications where user_id = $1 and kind = 'task.submitted'`, [u.adminA]);
    expect(n.rows[0].n).toBe(1);
  });

  it("does not let an assignee approve their own work", async () => {
    await expect(asUser(db, u.emp1, `select change_task_status($1, 'completed')`, [task])).rejects.toThrow(/cannot move/);
    await expect(asUser(db, u.empB, `select change_task_status($1, 'in_progress')`, [task])).rejects.toThrow(/cannot change this task/);
    await expect(asUser(db, u.hrA, `select change_task_status($1, 'completed')`, [task])).rejects.toThrow(/cannot change this task/);
  });

  it("lets the admin request changes with a note, then approve", async () => {
    await expect(asUser(db, u.adminA, `select change_task_status($1, 'changes_requested')`, [task])).rejects.toThrow(/what needs to change/);
    await asUser(db, u.adminA, `select change_task_status($1, 'changes_requested', 'Add totals')`, [task]);
    await asUser(db, u.emp2, `select change_task_status($1, 'in_progress')`, [task]);
    await asUser(db, u.emp2, `select change_task_status($1, 'submitted')`, [task]);
    await asUser(db, u.adminA, `select change_task_status($1, 'completed')`, [task]);
    const { rows } = await backend(db, `select status, completed_at from tasks where id = $1`, [task]);
    expect(rows[0].status).toBe("completed");
    expect(rows[0].completed_at).not.toBeNull();
    const h = await asUser(db, u.emp1, `select to_status from task_events where task_id = $1 and kind = 'status' order by id`, [task]);
    expect(h.rows.map((r) => r.to_status)).toEqual(["in_progress", "submitted", "changes_requested", "in_progress", "submitted", "completed"]);
  });
});

describe("priority order, comments, attachments, archive", () => {
  it("reorders only the caller's own assignments", async () => {
    const t2 = (await asUser<{ id: string }>(db, u.adminA, `select create_task($1, 'Second', null, 'low', null, $2) as id`, [c.A, [u.emp2]])).rows[0].id;
    await asUser(db, u.emp2, `select reorder_my_tasks($1)`, [[t2, task]]);
    const { rows } = await backend(db, `select task_id from task_assignees where user_id = $1 order by sort_order`, [u.emp2]);
    expect(rows.map((r) => r.task_id)).toEqual([t2, task]);
    await asUser(db, u.emp1, `select reorder_my_tasks($1)`, [[t2]]);
    const other = await backend(db, `select count(*)::int as n from task_assignees where user_id = $1 and task_id = $2`, [u.emp1, t2]);
    expect(other.rows[0].n).toBe(0);
  });

  it("allows comments from participants, not outsiders or HR", async () => {
    await asUser(db, u.emp1, `select add_task_comment($1, 'Done, see totals')`, [task]);
    await expect(asUser(db, u.empB, `select add_task_comment($1, 'hi')`, [task])).rejects.toThrow(/cannot comment/);
    await expect(asUser(db, u.hrA, `select add_task_comment($1, 'hi')`, [task])).rejects.toThrow(/cannot comment/);
  });

  it("keeps attachments in the task's folder", async () => {
    const path = `${task}/abc-report.pdf`;
    await asUser(db, u.emp1, `insert into storage.objects (bucket_id, name, owner) values ('task-attachments', $1, $2)`, [path, u.emp1]);
    await expect(
      asUser(db, u.empB, `insert into storage.objects (bucket_id, name, owner) values ('task-attachments', $1, $2)`, [`${task}/x.pdf`, u.empB]),
    ).rejects.toThrow(/row-level security/);
    await asUser(db, u.emp1, `select register_task_attachment($1, $2, 'report.pdf', 'application/pdf', 1000)`, [task, path]);
    await expect(asUser(db, u.emp1, `select register_task_attachment($1, $2, 'r.pdf', 'application/pdf', 10)`, [task, `${u.emp1}/x.pdf`])).rejects.toThrow(/Invalid attachment path/);
    expect((await asUser(db, u.empB, `select id from storage.objects where name = $1`, [path])).rowCount).toBe(0);
    expect((await asUser(db, u.hrA, `select id from storage.objects where name = $1`, [path])).rowCount).toBe(1);
  });

  it("archives read-only and only by admins", async () => {
    await expect(asUser(db, u.emp1, `select set_task_archived($1, true)`, [task])).rejects.toThrow(/Only an admin/);
    await asUser(db, u.adminA, `select set_task_archived($1, true)`, [task]);
    await expect(asUser(db, u.emp1, `select add_task_comment($1, 'late')`, [task])).rejects.toThrow(/cannot comment/);
    await expect(asUser(db, u.adminA, `select change_task_status($1, 'todo')`, [task])).rejects.toThrow(/Archived/);
    await asUser(db, u.adminA, `select set_task_archived($1, false)`, [task]);
    await asUser(db, u.adminA, `select change_task_status($1, 'todo')`, [task]);
    expect(await status(task)).toBe("todo");
  });
});
