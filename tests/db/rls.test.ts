import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { asAnon, asUser, backend, createTestDb, createUser, type Db } from "./harness";

let db: Db;
const u: Record<string, string> = {};
const c: Record<string, string> = {};
const d: Record<string, string> = {};

beforeAll(async () => {
  db = await createTestDb();
  u.super = await createUser(db, "owner@test.local", ["super_admin"], "Group Owner");
  u.adminA = await createUser(db, "admin.a@test.local", ["admin"]);
  u.deptAdminA = await createUser(db, "dept.admin.a@test.local", ["admin"]);
  u.headB = await createUser(db, "head.b@test.local", ["admin"]);
  u.hrCentral = await createUser(db, "hr.central@test.local", ["hr"]);
  u.hrB = await createUser(db, "hr.b@test.local", ["hr"]);
  u.empA1 = await createUser(db, "emp.a1@test.local", ["employee"]);
  u.empA2 = await createUser(db, "emp.a2@test.local", ["employee"]);
  u.empB = await createUser(db, "emp.b@test.local", ["employee"]);
  u.multi = await createUser(db, "multi@test.local", ["employee"]);
  u.noRole = await createUser(db, "norole@test.local", []);

  const company = async (name: string) =>
    (await backend<{ id: string }>(db, `insert into companies (name) values ($1) returning id`, [name])).rows[0].id;
  c.A = await company("Pak British Institute");
  c.B = await company("Pak British Consultancy");
  d.A_it = (await backend<{ id: string }>(db, `insert into departments (company_id, name) values ($1, 'IT') returning id`, [c.A])).rows[0].id;
  d.A_ops = (await backend<{ id: string }>(db, `insert into departments (company_id, name) values ($1, 'Operations') returning id`, [c.A])).rows[0].id;

  const assign = (user: string, comp: string, dept: string | null = null, primary = true) =>
    backend(db, `insert into company_assignments (user_id, company_id, department_id, is_primary) values ($1, $2, $3, $4)`, [user, comp, dept, primary]);
  await assign(u.empA1, c.A, d.A_it);
  await assign(u.empA2, c.A, d.A_ops);
  await assign(u.empB, c.B);
  await assign(u.multi, c.A, d.A_it, true);
  await assign(u.multi, c.B, null, false);
  await assign(u.super, c.A);

  await backend(db, `insert into admin_assignments (admin_id, company_id) values ($1, $2)`, [u.adminA, c.A]);
  await backend(db, `insert into admin_assignments (admin_id, company_id, department_id) values ($1, $2, $3)`, [u.deptAdminA, c.A, d.A_it]);
  await backend(db, `insert into company_heads (company_id, user_id) values ($1, $2)`, [c.B, u.headB]);
  await backend(db, `insert into hr_assignments (hr_id, company_id) values ($1, null)`, [u.hrCentral]);
  await backend(db, `insert into hr_assignments (hr_id, company_id) values ($1, $2)`, [u.hrB, c.B]);
});

afterAll(async () => {
  await db?.close();
});

const visibleProfiles = async (as: string) =>
  (await asUser<{ id: string }>(db, as, `select id from profiles`)).rows.map((r) => r.id).sort();

describe("schema hygiene", () => {
  it("enables RLS on every table in the public schema", async () => {
    const { rows } = await backend<{ relname: string }>(
      db,
      `select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity`,
    );
    expect(rows).toEqual([]);
  });

  it("gives anonymous visitors no access to any table", async () => {
    await expect(asAnon(db, `select * from profiles`)).rejects.toThrow(/permission denied/);
    await expect(asAnon(db, `select * from companies`)).rejects.toThrow(/permission denied/);
    await expect(asAnon(db, `select public.get_my_context()`)).rejects.toThrow(/permission denied/);
  });

  it("does not let signed-in users call private helpers via the API schema", async () => {
    const { rows } = await backend<{ n: number }>(
      db,
      `select count(*)::int n from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public' and p.proname like 'is_%'`,
    );
    expect(rows[0].n).toBe(0);
  });
});

describe("employees", () => {
  it("see only their own profile", async () => {
    expect(await visibleProfiles(u.empA1)).toEqual([u.empA1]);
  });

  it("cannot read another employee's assignments or roles", async () => {
    const a = await asUser(db, u.empA1, `select * from company_assignments where user_id = $1`, [u.empA2]);
    expect(a.rowCount).toBe(0);
    const r = await asUser(db, u.empA1, `select * from user_roles where user_id = $1`, [u.empA2]);
    expect(r.rowCount).toBe(0);
  });

  it("see only the companies they belong to", async () => {
    const { rows } = await asUser<{ id: string }>(db, u.empA1, `select id from companies`);
    expect(rows.map((r) => r.id)).toEqual([c.A]);
    const multi = await asUser<{ id: string }>(db, u.multi, `select id from companies order by name`);
    expect(multi.rows.map((r) => r.id).sort()).toEqual([c.A, c.B].sort());
  });

  it("can edit their own phone but not their status, employee ID or name", async () => {
    await asUser(db, u.empA1, `update profiles set phone = '0300' where id = $1`, [u.empA1]);
    await expect(asUser(db, u.empA1, `update profiles set account_status = 'active' where id = $1`, [u.empA1])).rejects.toThrow(/cannot change these fields/);
    await expect(asUser(db, u.empA1, `update profiles set onboarding_status = 'approved' where id = $1`, [u.empA1])).rejects.toThrow(/cannot change these fields/);
    await expect(asUser(db, u.empA1, `update profiles set employee_code = 'X1' where id = $1`, [u.empA1])).rejects.toThrow(/cannot change these fields/);
  });

  it("cannot grant themselves a role", async () => {
    await expect(asUser(db, u.empA1, `insert into user_roles (user_id, role) values ($1, 'admin')`, [u.empA1])).rejects.toThrow();
    await expect(asUser(db, u.empA1, `insert into user_roles (user_id, role) values ($1, 'super_admin')`, [u.empA1])).rejects.toThrow();
  });

  it("cannot see the audit log or insert into it", async () => {
    expect((await asUser(db, u.empA1, `select * from audit_logs`)).rowCount).toBe(0);
    await expect(asUser(db, u.empA1, `insert into audit_logs (action, entity_type) values ('x', 'y')`)).rejects.toThrow(/permission denied/);
    await expect(asUser(db, u.empA1, `select log_audit_event($1, 'x', 'y')`, [u.empA1])).rejects.toThrow(/permission denied/);
  });

  it("cannot create companies or assign themselves to one", async () => {
    await expect(asUser(db, u.empA1, `insert into companies (name) values ('Rogue')`)).rejects.toThrow(/row-level security/);
    await expect(asUser(db, u.empA1, `insert into company_assignments (user_id, company_id) values ($1, $2)`, [u.empA1, c.B])).rejects.toThrow(/row-level security/);
  });
});

describe("admins", () => {
  it("see employees of their company and not of other companies", async () => {
    const seen = await visibleProfiles(u.adminA);
    expect(seen).toContain(u.empA1);
    expect(seen).toContain(u.empA2);
    expect(seen).toContain(u.multi);
    expect(seen).not.toContain(u.empB);
  });

  it("with a department scope see only that department", async () => {
    const seen = await visibleProfiles(u.deptAdminA);
    expect(seen).toContain(u.empA1);
    expect(seen).not.toContain(u.empA2);
    expect(seen).not.toContain(u.empB);
  });

  it("as company head reach the whole company", async () => {
    const seen = await visibleProfiles(u.headB);
    expect(seen).toContain(u.empB);
    expect(seen).toContain(u.multi);
    expect(seen).not.toContain(u.empA1);
  });

  it("cannot read or change a company they do not administer", async () => {
    const { rows } = await asUser<{ id: string }>(db, u.adminA, `select id from companies`);
    expect(rows.map((r) => r.id)).toEqual([c.A]);
    const res = await asUser(db, u.adminA, `update company_assignments set designation = 'x' where company_id = $1`, [c.B]);
    expect(res.rowCount).toBe(0);
  });

  it("cannot transfer an employee into a company they do not administer", async () => {
    await expect(
      asUser(db, u.adminA, `update company_assignments set company_id = $1, department_id = null where user_id = $2`, [c.B, u.empA2]),
    ).rejects.toThrow(/row-level security/);
  });

  it("cannot modify, demote or deactivate a Super Admin", async () => {
    await expect(asUser(db, u.adminA, `update profiles set full_name = 'Hacked' where id = $1`, [u.super])).resolves.toMatchObject({ rowCount: 0 });
    await expect(asUser(db, u.adminA, `delete from user_roles where user_id = $1`, [u.super])).resolves.toMatchObject({ rowCount: 0 });
    await expect(asUser(db, u.adminA, `update company_assignments set designation = 'x' where user_id = $1`, [u.super])).rejects.toThrow(/Super Admin/);
    await expect(asUser(db, u.adminA, `update company_assignments set status = 'archived' where user_id = $1`, [u.super])).rejects.toThrow(/Super Admin/);
    const { rows } = await backend<{ full_name: string }>(db, `select full_name from profiles where id = $1`, [u.super]);
    expect(rows[0].full_name).toBe("Group Owner");
  });

  it("cannot grant any role, including to themselves", async () => {
    await expect(asUser(db, u.adminA, `insert into user_roles (user_id, role) values ($1, 'hr')`, [u.empA1])).rejects.toThrow();
    await expect(asUser(db, u.adminA, `insert into user_roles (user_id, role) values ($1, 'super_admin')`, [u.adminA])).rejects.toThrow();
  });

  it("cannot change registration verification status (HR only)", async () => {
    await expect(asUser(db, u.adminA, `update profiles set onboarding_status = 'approved' where id = $1`, [u.empA1])).rejects.toThrow(/Only HR/);
  });

  it("cannot assign themselves to more companies", async () => {
    await expect(asUser(db, u.adminA, `insert into admin_assignments (admin_id, company_id) values ($1, $2)`, [u.adminA, c.B])).rejects.toThrow(/row-level security/);
  });
});

describe("HR", () => {
  it("centralised HR sees staff of every company", async () => {
    const seen = await visibleProfiles(u.hrCentral);
    for (const id of [u.empA1, u.empA2, u.empB, u.multi]) expect(seen).toContain(id);
  });

  it("company HR sees only its company", async () => {
    const seen = await visibleProfiles(u.hrB);
    expect(seen).toContain(u.empB);
    expect(seen).not.toContain(u.empA1);
  });

  it("can change registration verification status within scope", async () => {
    await asUser(db, u.hrB, `update profiles set onboarding_status = 'submitted' where id = $1`, [u.empB]);
    const res = await asUser(db, u.hrB, `update profiles set onboarding_status = 'approved' where id = $1`, [u.empA1]);
    expect(res.rowCount).toBe(0);
  });

  it("cannot modify a Super Admin or change their privileges", async () => {
    expect((await asUser(db, u.hrCentral, `update profiles set account_status = 'suspended' where id = $1`, [u.super])).rowCount).toBe(0);
    expect((await asUser(db, u.hrCentral, `delete from user_roles where user_id = $1`, [u.super])).rowCount).toBe(0);
    await expect(asUser(db, u.hrCentral, `insert into user_roles (user_id, role) values ($1, 'super_admin')`, [u.hrCentral])).rejects.toThrow();
  });

  it("does not see HR assignments of others", async () => {
    const { rows } = await asUser<{ hr_id: string }>(db, u.hrB, `select hr_id from hr_assignments`);
    expect(rows.map((r) => r.hr_id)).toEqual([u.hrB]);
  });
});

describe("Super Admin", () => {
  it("sees everyone and every company", async () => {
    const seen = await visibleProfiles(u.super);
    expect(seen.length).toBe(11);
    const comps = await asUser(db, u.super, `select id from companies`);
    expect(comps.rowCount).toBe(2);
  });

  it("can create a company, department and admin assignment", async () => {
    const { rows } = await asUser<{ id: string }>(db, u.super, `insert into companies (name) values ('Pak British Media & Digital Academy') returning id`);
    c.C = rows[0].id;
    await asUser(db, u.super, `insert into departments (company_id, name) values ($1, 'Design')`, [c.C]);
    await asUser(db, u.super, `insert into admin_assignments (admin_id, company_id) values ($1, $2)`, [u.adminA, c.C]);
    const after = await asUser<{ id: string }>(db, u.adminA, `select id from companies`);
    expect(after.rows.map((r) => r.id).sort()).toEqual([c.A, c.C].sort());
  });

  it("can grant and revoke roles, and every change is audited", async () => {
    await asUser(db, u.super, `insert into user_roles (user_id, role) values ($1, 'hr')`, [u.empA2]);
    await asUser(db, u.super, `delete from user_roles where user_id = $1 and role = 'hr'`, [u.empA2]);
    const { rows } = await asUser<{ action: string; actor_id: string }>(
      db, u.super,
      `select action, actor_id from audit_logs where entity_type = 'user_roles' and entity_id = $1 order by created_at`,
      [u.empA2],
    );
    expect(rows.map((r) => r.action)).toEqual(["user_roles.insert", "user_roles.insert", "user_roles.delete"]);
    expect(rows.slice(1).every((r) => r.actor_id === u.super)).toBe(true);
  });

  it("cannot remove or suspend the last Super Admin", async () => {
    await expect(asUser(db, u.super, `delete from user_roles where user_id = $1 and role = 'super_admin'`, [u.super])).rejects.toThrow(/last Super Admin/);
    await expect(asUser(db, u.super, `update profiles set account_status = 'suspended' where id = $1`, [u.super])).rejects.toThrow(/last Super Admin/);
  });

  it("can protect a second Super Admin, which admins then cannot touch", async () => {
    const second = await createUser(db, "owner2@test.local", []);
    await asUser(db, u.super, `insert into user_roles (user_id, role) values ($1, 'super_admin')`, [second]);
    await asUser(db, u.super, `insert into company_assignments (user_id, company_id) values ($1, $2)`, [second, c.A]);
    expect((await asUser(db, u.adminA, `update profiles set full_name = 'x' where id = $1`, [second])).rowCount).toBe(0);
    // now that two exist, one may be removed by a Super Admin
    await asUser(db, u.super, `delete from user_roles where user_id = $1 and role = 'super_admin'`, [second]);
  });

  it("cannot edit or delete audit history", async () => {
    await expect(asUser(db, u.super, `delete from audit_logs`)).rejects.toThrow(/permission denied/);
    await expect(backend(db, `update audit_logs set action = 'x'`)).rejects.toThrow(/cannot be changed/);
    await expect(backend(db, `delete from audit_logs`)).rejects.toThrow(/cannot be changed/);
    await expect(backend(db, `truncate audit_logs`)).rejects.toThrow(/cannot be changed/);
  });
});

describe("account status and context", () => {
  it("returns the caller's routing context with roles and scopes", async () => {
    const { rows } = await asUser<{ ctx: Record<string, unknown> }>(db, u.hrCentral, `select get_my_context() ctx`);
    expect(rows[0].ctx).toMatchObject({ roles: ["hr"], hr_centralised: true, enabled: true, account_status: "invited" });
    expect((rows[0].ctx.hr_company_ids as string[]).length).toBeGreaterThanOrEqual(2);
  });

  it("marks an invited account active on first sign-in", async () => {
    await backend(db, `update auth.users set last_sign_in_at = now() where id = $1`, [u.empA2]);
    const { rows } = await backend<{ account_status: string }>(db, `select account_status from profiles where id = $1`, [u.empA2]);
    expect(rows[0].account_status).toBe("active");
  });

  it("a suspended user loses access, even to their own records", async () => {
    await asUser(db, u.adminA, `update profiles set account_status = 'suspended' where id = $1`, [u.empA2]);
    expect(await visibleProfiles(u.empA2)).toEqual([]);
    expect((await asUser(db, u.empA2, `select * from companies`)).rowCount).toBe(0);
    const { rows } = await asUser<{ ctx: { enabled: boolean } }>(db, u.empA2, `select get_my_context() ctx`);
    expect(rows[0].ctx.enabled).toBe(false);
  });

  it("a suspended admin loses admin reach", async () => {
    await asUser(db, u.super, `update profiles set account_status = 'suspended' where id = $1`, [u.deptAdminA]);
    expect(await visibleProfiles(u.deptAdminA)).toEqual([]);
  });

  it("a user with no role sees only themself", async () => {
    expect(await visibleProfiles(u.noRole)).toEqual([u.noRole]);
  });
});
