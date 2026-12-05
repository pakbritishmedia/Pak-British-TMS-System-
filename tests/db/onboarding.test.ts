import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { asUser, backend, createTestDb, createUser, type Db } from "./harness";

let db: Db;
const u: Record<string, string> = {};
const c: Record<string, string> = {};

const newAuthUser = async (email: string) =>
  (await backend<{ id: string }>(db, `insert into auth.users (email) values ($1) returning id`, [email])).rows[0].id;

const upload = (user: string, path: string) =>
  asUser(db, user, `insert into storage.objects (bucket_id, name, owner) values ('employee-documents', $1, $2)`, [path, user]);

const fullDraft = {
  full_name: "Ali Raza",
  father_name: "Raza Khan",
  cnic: "35202-1234567-1",
  phone: "03001234567",
  address: "Lahore",
  emergency_name: "Sara",
  emergency_relationship: "Sister",
  emergency_phone: "03007654321",
};

beforeAll(async () => {
  db = await createTestDb();
  u.super = await createUser(db, "owner@test.local", ["super_admin"]);
  u.adminA = await createUser(db, "admin.a@test.local", ["admin"]);
  u.hrA = await createUser(db, "hr.a@test.local", ["hr"]);
  u.hrB = await createUser(db, "hr.b@test.local", ["hr"]);
  c.A = (await backend<{ id: string }>(db, `insert into companies (name) values ('A') returning id`)).rows[0].id;
  c.B = (await backend<{ id: string }>(db, `insert into companies (name) values ('B') returning id`)).rows[0].id;
  await backend(db, `insert into admin_assignments (admin_id, company_id) values ($1, $2)`, [u.adminA, c.A]);
  await backend(db, `insert into hr_assignments (hr_id, company_id) values ($1, $2)`, [u.hrA, c.A]);
  await backend(db, `insert into hr_assignments (hr_id, company_id) values ($1, $2)`, [u.hrB, c.B]);
});

afterAll(async () => {
  await db?.close();
});

describe("account provisioning", () => {
  it("lets an admin set up a fresh employee account in their company", async () => {
    u.emp = await newAuthUser("emp@test.local");
    await asUser(db, u.adminA, `select provision_account($1, 'employee', $2, null, 'Teacher', 'PBI-001', 'ali', 'Ali Raza')`, [u.emp, c.A]);
    const { rows } = await backend(db, `select employee_code, created_by, onboarding_status from profiles where id = $1`, [u.emp]);
    expect(rows[0]).toMatchObject({ employee_code: "PBI-001", created_by: u.adminA, onboarding_status: "not_started" });
  });

  it("refuses another company, an existing account, or Admin/HR roles from an admin", async () => {
    const x = await newAuthUser("x@test.local");
    await expect(asUser(db, u.adminA, `select provision_account($1, 'employee', $2)`, [x, c.B])).rejects.toThrow(/cannot add people/);
    await expect(asUser(db, u.adminA, `select provision_account($1, 'admin', $2)`, [x, c.A])).rejects.toThrow(/Only a Super Admin/);
    await expect(asUser(db, u.adminA, `select provision_account($1, 'employee', $2)`, [u.emp, c.A])).rejects.toThrow(/already set up/);
    await expect(asUser(db, u.adminA, `select provision_account($1, 'employee', $2)`, [u.hrA, c.A])).rejects.toThrow(/already set up/);
    await expect(asUser(db, u.adminA, `select provision_account($1, 'super_admin', $2)`, [x, c.A])).rejects.toThrow(/appointed separately/);
  });

  it("lets a Super Admin create a central HR account", async () => {
    const h = await newAuthUser("hr.central@test.local");
    u.hrCentral = h;
    await asUser(db, u.super, `select provision_account($1, 'hr', null, null, null, null, null, 'Central HR', 'permanent', null, null)`, [h]);
    const { rows } = await backend(db, `select company_id from hr_assignments where hr_id = $1`, [h]);
    expect(rows).toEqual([{ company_id: null }]);
  });
});

describe("first-login registration", () => {
  it("saves a draft and validates CNIC format", async () => {
    await expect(asUser(db, u.emp, `select save_registration($1)`, [{ ...fullDraft, cnic: "123" }])).rejects.toThrow(/CNIC/);
    await asUser(db, u.emp, `select save_registration($1)`, [fullDraft]);
    const { rows } = await backend(db, `select onboarding_status from profiles where id = $1`, [u.emp]);
    expect(rows[0].onboarding_status).toBe("draft");
  });

  it("refuses submission until documents are uploaded", async () => {
    await expect(asUser(db, u.emp, `select submit_registration()`)).rejects.toThrow(/photograph, CNIC front image, CNIC back image/);
  });

  it("only allows uploads into the employee's own folder", async () => {
    await expect(upload(u.emp, `${u.adminA}/photo-x.jpg`)).rejects.toThrow(/row-level security/);
    await expect(asUser(db, u.emp, `select register_document('photo', $1, 'image/jpeg', 1000)`, [`${u.emp}/missing.jpg`])).rejects.toThrow(/not uploaded/);
  });

  it("submits with documents and notifies only HR responsible (company HR and central HR) for the employee", async () => {
    for (const t of ["photo", "cnic_front", "cnic_back"]) {
      const path = `${u.emp}/${t}-1.jpg`;
      await upload(u.emp, path);
      await asUser(db, u.emp, `select register_document($1, $2, 'image/jpeg', 2000)`, [t, path]);
    }
    await asUser(db, u.emp, `select submit_registration()`);
    const n = await backend<{ user_id: string }>(db, `select user_id from notifications where kind = 'registration.submitted'`);
    expect(n.rows.map((r) => r.user_id).sort()).toEqual([u.hrA, u.hrCentral].sort());
  });

  it("locks the registration and uploads while HR reviews", async () => {
    await expect(asUser(db, u.emp, `select save_registration($1)`, [fullDraft])).rejects.toThrow(/with HR/);
    await expect(upload(u.emp, `${u.emp}/photo-2.jpg`)).rejects.toThrow(/row-level security/);
  });

  it("keeps personal details and documents from admins and other companies' HR", async () => {
    expect((await asUser(db, u.adminA, `select * from employee_onboarding where user_id = $1`, [u.emp])).rowCount).toBe(0);
    expect((await asUser(db, u.hrB, `select * from employee_onboarding where user_id = $1`, [u.emp])).rowCount).toBe(0);
    expect((await asUser(db, u.hrB, `select * from storage.objects where name like $1`, [`${u.emp}/%`])).rowCount).toBe(0);
    expect((await asUser(db, u.hrA, `select * from storage.objects where name like $1`, [`${u.emp}/%`])).rowCount).toBe(3);
    expect((await asUser(db, u.hrA, `select cnic from employee_onboarding where user_id = $1`, [u.emp])).rows[0].cnic).toBe("35202-1234567-1");
  });

  it("lets only responsible HR decide, and needs a reason to return", async () => {
    await expect(asUser(db, u.adminA, `select review_registration($1, 'approved')`, [u.emp])).rejects.toThrow(/Only HR/);
    await expect(asUser(db, u.hrB, `select review_registration($1, 'approved')`, [u.emp])).rejects.toThrow(/Only HR/);
    await expect(asUser(db, u.hrA, `select review_registration($1, 'returned', '  ')`, [u.emp])).rejects.toThrow(/correcting/);
  });

  it("returns for corrections, then approves after resubmission", async () => {
    await asUser(db, u.hrA, `select review_registration($1, 'returned', 'CNIC back is blurry')`, [u.emp]);
    const returned = await backend(db, `select onboarding_status from profiles where id = $1`, [u.emp]);
    expect(returned.rows[0].onboarding_status).toBe("returned");
    const path = `${u.emp}/cnic_back-2.jpg`;
    await upload(u.emp, path);
    await asUser(db, u.emp, `select register_document('cnic_back', $1, 'image/png', 3000)`, [path]);
    await asUser(db, u.emp, `select submit_registration()`);
    await asUser(db, u.hrA, `select review_registration($1, 'approved')`, [u.emp]);
    const { rows } = await backend(db, `select onboarding_status from profiles where id = $1`, [u.emp]);
    expect(rows[0].onboarding_status).toBe("approved");
    const notes = await asUser<{ kind: string }>(db, u.emp, `select kind from notifications order by created_at`);
    expect(notes.rows.map((r) => r.kind)).toEqual(["registration.returned", "registration.approved"]);
    const history = await backend(db, `select decision from hr_verifications where user_id = $1 order by created_at`, [u.emp]);
    expect(history.rows.map((r) => r.decision)).toEqual(["returned", "approved"]);
  });

  it("rejects a CNIC already used by another employee", async () => {
    const e2 = await newAuthUser("emp2@test.local");
    await asUser(db, u.adminA, `select provision_account($1, 'employee', $2)`, [e2, c.A]);
    await expect(asUser(db, e2, `select save_registration($1)`, [fullDraft])).rejects.toThrow(/already registered/);
  });

  it("lets people read and clear only their own notifications", async () => {
    expect((await asUser(db, u.hrB, `select * from notifications where user_id = $1`, [u.emp])).rowCount).toBe(0);
    const { rows } = await asUser<{ n: number }>(db, u.emp, `select mark_notifications_read() n`);
    expect(rows[0].n).toBe(2);
  });
});
