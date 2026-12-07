import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { asUser, backend, createTestDb, createUser, type Db } from "./harness";

let db: Db;
const u: Record<string, string> = {};
const c: Record<string, string> = {};
let task = "";

const place = (user: string, company: string) =>
  backend(db, `insert into company_assignments (user_id, company_id) values ($1, $2)`, [user, company]);

beforeAll(async () => {
  db = await createTestDb();
  u.super = await createUser(db, "owner@test.local", ["super_admin"]);
  u.adminA = await createUser(db, "admin.a@test.local", ["admin"]);
  u.adminB = await createUser(db, "admin.b@test.local", ["admin"]);
  u.lead = await createUser(db, "lead@test.local", ["employee"], "Team Lead");
  u.emp = await createUser(db, "emp@test.local", ["employee"], "Worker One");
  u.emp2 = await createUser(db, "emp2@test.local", ["employee"]);
  u.empB = await createUser(db, "empb@test.local", ["employee"]);
  c.A = (await backend<{ id: string }>(db, `insert into companies (name) values ('A') returning id`)).rows[0].id;
  c.B = (await backend<{ id: string }>(db, `insert into companies (name) values ('B') returning id`)).rows[0].id;
  await backend(db, `insert into admin_assignments (admin_id, company_id) values ($1, $2), ($3, $4)`, [u.adminA, c.A, u.adminB, c.B]);
  for (const id of [u.lead, u.emp, u.emp2]) await place(id, c.A);
  await place(u.empB, c.B);
});
afterAll(async () => {
  await db?.close();
});

describe("choosing task assigners", () => {
  it("does not let an employee assign tasks before they are chosen", async () => {
    await expect(asUser(db, u.lead, `select create_task($1, 'Xx', null, 'low', null, $2)`, [c.A, [u.emp]])).rejects.toThrow(/cannot create tasks/);
    expect((await asUser(db, u.lead, `select * from delegate_assignable_people()`)).rowCount).toBe(0);
  });

  it("only lets Super Admin or that company's Admin choose assigners", async () => {
    await expect(asUser(db, u.emp, `select set_task_delegate($1, $2, true)`, [u.lead, c.A])).rejects.toThrow(/Only Super Admin/);
    await expect(asUser(db, u.adminB, `select set_task_delegate($1, $2, true)`, [u.lead, c.A])).rejects.toThrow(/Only Super Admin/);
  });

  it("refuses Admins and people outside the company", async () => {
    await expect(asUser(db, u.super, `select set_task_delegate($1, $2, true)`, [u.adminA, c.A])).rejects.toThrow(/Admins can already/);
    await expect(asUser(db, u.adminA, `select set_task_delegate($1, $2, true)`, [u.empB, c.A])).rejects.toThrow(/active member/);
  });

  it("lets the company Admin choose an assigner, tells them, and logs it", async () => {
    await asUser(db, u.adminA, `select set_task_delegate($1, $2, true)`, [u.lead, c.A]);
    await asUser(db, u.adminA, `select set_task_delegate($1, $2, true)`, [u.lead, c.A]); // twice is fine
    const n = await backend(db, `select count(*)::int as n from notifications where user_id = $1 and kind = 'task_delegate'`, [u.lead]);
    expect(n.rows[0].n).toBe(1);
    const a = await backend(db, `select count(*)::int as n from audit_logs where action = 'task_delegate.granted'`);
    expect(a.rows[0].n).toBe(1);
    expect((await asUser(db, u.lead, `select company_id from task_delegates`)).rows).toEqual([{ company_id: c.A }]);
    expect((await asUser(db, u.emp, `select id from task_delegates`)).rowCount).toBe(0);
    expect((await asUser(db, u.adminA, `select id from task_delegates`)).rowCount).toBe(1);
    expect((await asUser(db, u.adminB, `select id from task_delegates`)).rowCount).toBe(0);
  });
});

describe("an assigner at work", () => {
  it("lists colleagues they may assign to, without Admins, themselves or other companies", async () => {
    const r = await asUser<{ user_id: string; full_name: string }>(db, u.lead, `select user_id, full_name from delegate_assignable_people()`);
    expect(r.rows.map((x) => x.user_id).sort()).toEqual([u.emp, u.emp2].sort());
    expect(r.rows.find((x) => x.user_id === u.emp)?.full_name).toBe("Worker One");
    const cs = await asUser(db, u.lead, `select distinct company_id from delegate_companies()`);
    expect(cs.rows).toEqual([{ company_id: c.A }]);
    expect((await asUser(db, u.emp, `select * from delegate_companies()`)).rowCount).toBe(0);
  });

  it("creates and assigns a task to a colleague", async () => {
    const { rows } = await asUser<{ id: string }>(db, u.lead, `select create_task($1, 'Call clients', null, 'high', null, $2) as id`, [c.A, [u.emp]]);
    task = rows[0].id;
    const n = await backend(db, `select count(*)::int as n from notifications where user_id = $1 and kind = 'task.assigned'`, [u.emp]);
    expect(n.rows[0].n).toBe(1);
    expect((await asUser(db, u.lead, `select id from tasks where id = $1`, [task])).rowCount).toBe(1);
    expect((await asUser(db, u.adminA, `select id from tasks where id = $1`, [task])).rowCount).toBe(1);
  });

  it("cannot assign to Admins or people of another company, or create there", async () => {
    await expect(asUser(db, u.lead, `select create_task($1, 'Xx', null, 'low', null, $2)`, [c.A, [u.adminA]])).rejects.toThrow(/Super Admin can assign/);
    await expect(asUser(db, u.lead, `select create_task($1, 'Xx', null, 'low', null, $2)`, [c.A, [u.empB]])).rejects.toThrow(/work in this company/);
    await expect(asUser(db, u.lead, `select create_task($1, 'Xx')`, [c.B])).rejects.toThrow(/cannot create tasks/);
  });

  it("manages and reviews only the tasks they created", async () => {
    await asUser(db, u.lead, `select update_task($1, 'Call all clients', null, 'high', null, $2)`, [task, [u.emp, u.emp2]]);
    await asUser(db, u.emp, `select change_task_status($1, 'in_progress')`, [task]);
    await asUser(db, u.emp, `select change_task_status($1, 'submitted')`, [task]);
    await asUser(db, u.lead, `select change_task_status($1, 'completed')`, [task]);
    expect((await backend(db, `select status from tasks where id = $1`, [task])).rows[0].status).toBe("completed");

    const adminTask = (await asUser<{ id: string }>(db, u.adminA, `select create_task($1, 'Admin job', null, 'low', null, $2) as id`, [c.A, [u.emp2]])).rows[0].id;
    expect((await asUser(db, u.lead, `select id from tasks where id = $1`, [adminTask])).rowCount).toBe(0);
    await expect(asUser(db, u.lead, `select update_task($1, 'hijack', null, 'low', null, null)`, [adminTask])).rejects.toThrow(/Only an admin/);
  });

  it("loses the right when the Admin turns it off, or when they leave the company", async () => {
    await asUser(db, u.adminA, `select set_task_delegate($1, $2, false)`, [u.lead, c.A]);
    await expect(asUser(db, u.lead, `select create_task($1, 'Xx')`, [c.A])).rejects.toThrow(/cannot create tasks/);
    expect((await asUser(db, u.lead, `select id from tasks where id = $1`, [task])).rowCount).toBe(0);

    await asUser(db, u.super, `select set_task_delegate($1, $2, true)`, [u.lead, c.A]);
    await asUser(db, u.lead, `select create_task($1, 'Back again')`, [c.A]);
    await backend(db, `update company_assignments set status = 'archived' where user_id = $1`, [u.lead]);
    await expect(asUser(db, u.lead, `select create_task($1, 'Xx')`, [c.A])).rejects.toThrow(/cannot create tasks/);
  });
});
