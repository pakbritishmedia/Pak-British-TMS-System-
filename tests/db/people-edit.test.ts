import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { asUser, backend, createTestDb, createUser, type Db } from "./harness";

let db: Db;
const u: Record<string, string> = {};
const c: Record<string, string> = {};

const edit = (actor: string, target: string, fields: Record<string, unknown> = {}) => {
  const v = { name: "Ali Raza", email: "emp@test.local", username: null, code: null, phone: null, status: null, company: null, dept: null, designation: null, type: null, joining: null, ...fields };
  return asUser(
    db,
    actor,
    `select admin_update_person($1, $2, $3, $4, $5, $6, $7::account_status, $8, $9, $10, $11::employment_type, $12::date)`,
    [target, v.name, v.email, v.username, v.code, v.phone, v.status, v.company, v.dept, v.designation, v.type, v.joining],
  );
};

beforeAll(async () => {
  db = await createTestDb();
  u.super = await createUser(db, "owner@test.local", ["super_admin"]);
  u.admin = await createUser(db, "admin@test.local", ["admin"]);
  u.emp = await createUser(db, "emp@test.local", ["employee"], "Ali");
  u.other = await createUser(db, "other@test.local", ["employee"]);
  await backend(db, `insert into auth.identities (provider_id, user_id, provider, identity_data) values ($1::text, $1::uuid, 'email', jsonb_build_object('email', 'emp@test.local'))`, [u.emp]);
  c.A = (await backend<{ id: string }>(db, `insert into companies (name) values ('A') returning id`)).rows[0].id;
  c.B = (await backend<{ id: string }>(db, `insert into companies (name) values ('B') returning id`)).rows[0].id;
  c.deptB = (await backend<{ id: string }>(db, `insert into departments (company_id, name) values ($1, 'Sales') returning id`, [c.B])).rows[0].id;
  await backend(db, `insert into admin_assignments (admin_id, company_id) values ($1, $2)`, [u.admin, c.A]);
  await backend(db, `insert into company_assignments (user_id, company_id, is_primary) values ($1, $2, true)`, [u.emp, c.A]);
  await backend(db, `insert into employee_employment (user_id, primary_company_id) values ($1, $2)`, [u.emp, c.A]);
});

afterAll(async () => {
  await db?.close();
});

describe("admin_update_person", () => {
  it("lets a Super Admin change name, email, IDs and placement, and keeps Auth in step", async () => {
    await edit(u.super, u.emp, {
      name: "Ali Raza Khan", email: "Ali.New@Test.local", username: "ali", code: "PB-7", phone: "0300",
      company: c.B, dept: c.deptB, designation: "Lead", type: "contract", joining: "2026-01-15",
    });
    const p = (await backend(db, `select full_name, email::text, username::text, employee_code::text, phone from profiles where id = $1`, [u.emp])).rows[0];
    expect(p).toEqual({ full_name: "Ali Raza Khan", email: "ali.new@test.local", username: "ali", employee_code: "PB-7", phone: "0300" });
    expect((await backend(db, `select email from auth.users where id = $1`, [u.emp])).rows[0].email).toBe("ali.new@test.local");
    expect((await backend(db, `select email from auth.identities where user_id = $1`, [u.emp])).rows[0].email).toBe("ali.new@test.local");
    const a = (await backend(db, `select company_id, department_id, designation from company_assignments where user_id = $1`, [u.emp])).rows[0];
    expect(a).toEqual({ company_id: c.B, department_id: c.deptB, designation: "Lead" });
    const e = (await backend(db, `select primary_company_id, employment_type, joining_date::text from employee_employment where user_id = $1`, [u.emp])).rows[0];
    expect(e).toEqual({ primary_company_id: c.B, employment_type: "contract", joining_date: "2026-01-15" });
  });

  it("refuses everyone but a Super Admin", async () => {
    await expect(edit(u.admin, u.emp, { email: "ali.new@test.local" })).rejects.toThrow(/Only a Super Admin|Admins can only edit employees/);
    await expect(edit(u.emp, u.emp, { email: "ali.new@test.local" })).rejects.toThrow(/Only a Super Admin/);
  });

  it("refuses duplicate emails, usernames and employee IDs", async () => {
    await expect(edit(u.super, u.other, { email: "ali.new@test.local" })).rejects.toThrow(/already uses this email/);
    await expect(edit(u.super, u.other, { email: "other@test.local", username: "ALI" })).rejects.toThrow(/already uses this username/);
    await expect(edit(u.super, u.other, { email: "other@test.local", code: "pb-7" })).rejects.toThrow(/already uses this employee ID/);
    await expect(edit(u.super, u.other, { email: "not-an-email" })).rejects.toThrow(/valid email/);
  });

  it("refuses a department from another company", async () => {
    await expect(edit(u.super, u.emp, { email: "ali.new@test.local", company: c.A, dept: c.deptB })).rejects.toThrow(/not part of the chosen company/);
  });

  it("suspending blocks sign-in and ends sessions; reactivating lifts the block", async () => {
    await backend(db, `insert into auth.sessions (user_id) values ($1)`, [u.other]);
    await edit(u.super, u.other, { email: "other@test.local", status: "suspended" });
    const s = (await backend(db, `select banned_until is not null as banned, (select count(*)::int from auth.sessions where user_id = $1) as sessions from auth.users where id = $1`, [u.other])).rows[0];
    expect(s).toEqual({ banned: true, sessions: 0 });
    await edit(u.super, u.other, { email: "other@test.local", status: "active" });
    expect((await backend(db, `select banned_until from auth.users where id = $1`, [u.other])).rows[0].banned_until).toBeNull();
  });

  it("does not let a Super Admin change their own status", async () => {
    await expect(edit(u.super, u.super, { name: "Owner", email: "owner@test.local", status: "suspended" })).rejects.toThrow(/own account/);
  });
});

describe("hardened grants", () => {
  it("blocks direct writes to employee tables and notification text", async () => {
    await expect(asUser(db, u.emp, `update employee_employment set employment_type = 'intern' where user_id = $1`, [u.emp])).rejects.toThrow(/permission denied/);
    await expect(asUser(db, u.emp, `update notifications set title = 'x' where user_id = $1`, [u.emp])).rejects.toThrow(/permission denied/);
    await expect(asUser(db, u.emp, `truncate notifications`)).rejects.toThrow(/permission denied/);
  });
});
