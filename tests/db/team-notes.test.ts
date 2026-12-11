import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { asUser, backend, createTestDb, createUser, type Db } from "./harness";

let db: Db;
const u: Record<string, string> = {};
let shared = "";
// A note that does not exist. Nothing can be private any more, so this stands in for "not a shared note".
const missing = "00000000-0000-0000-0000-000000000000";

beforeAll(async () => {
  db = await createTestDb();
  u.sa = await createUser(db, "sa@test.local", ["super_admin"], "Owner Boss");
  u.emp = await createUser(db, "emp@test.local", ["employee"], "Ali Khan");
  u.peer = await createUser(db, "peer@test.local", ["employee"], "Peer Person");
  u.outsider = await createUser(db, "out@test.local", ["employee"]);
  const A = (await backend<{ id: string }>(db, `insert into companies (name) values ('Alpha') returning id`)).rows[0].id;
  const B = (await backend<{ id: string }>(db, `insert into companies (name) values ('Beta') returning id`)).rows[0].id;
  for (const id of [u.emp, u.peer]) await backend(db, `insert into company_assignments (user_id, company_id, is_primary) values ($1, $2, true)`, [id, A]);
  await backend(db, `insert into company_assignments (user_id, company_id, is_primary) values ($1, $2, true)`, [u.outsider, B]);
  shared = (await asUser<{ id: string }>(db, u.emp, `insert into personal_notes (title, note_date) values ('Visited client', current_date) returning id`)).rows[0].id;
});
afterAll(async () => {
  await db?.close();
});

describe("team notes feed", () => {
  it("shows shared notes with the author's company to colleagues, Super Admin and the owner", async () => {
    const sa = await asUser(db, u.sa, `select id, author, companies from team_notes()`);
    expect(sa.rows).toEqual([{ id: shared, author: "Ali Khan", companies: ["Alpha"] }]);
    expect((await asUser(db, u.peer, `select id from team_notes()`)).rows).toEqual([{ id: shared }]);
    expect((await asUser(db, u.emp, `select id from team_notes()`)).rows).toEqual([{ id: shared }]);
    expect((await asUser(db, u.outsider, `select id from team_notes()`)).rowCount).toBe(0);
  });
});

describe("Super Admin remarks", () => {
  it("lets only Super Admin remark, and only on notes that exist", async () => {
    await expect(asUser(db, u.peer, `select add_note_remark($1, 'Nice')`, [shared])).rejects.toThrow(/Only Super Admin/);
    await expect(asUser(db, u.sa, `select add_note_remark($1, 'Hmm')`, [missing])).rejects.toThrow(/not shared/);
    await expect(asUser(db, u.sa, `select add_note_remark($1, '  ')`, [shared])).rejects.toThrow(/Write a remark/);
    await asUser(db, u.sa, `select add_note_remark($1, 'Good work, follow up Friday')`, [shared]);
    const n = await backend(db, `select count(*)::int as n from notifications where user_id = $1 and kind = 'note.remark'`, [u.emp]);
    expect(n.rows[0].n).toBe(1);
  });

  it("shows remarks to the owner and Super Admin, not to colleagues", async () => {
    const owner = await asUser<{ remarks: { body: string; author: string }[] }>(db, u.emp, `select remarks from team_notes()`);
    expect(owner.rows[0].remarks.map((r) => [r.body, r.author])).toEqual([["Good work, follow up Friday", "Owner Boss"]]);
    expect((await asUser<{ remarks: unknown[] }>(db, u.sa, `select remarks from team_notes()`)).rows[0].remarks).toHaveLength(1);
    expect((await asUser<{ remarks: unknown[] }>(db, u.peer, `select remarks from team_notes()`)).rows[0].remarks).toHaveLength(0);
    expect((await asUser(db, u.peer, `select id from note_remarks`)).rowCount).toBe(0);
    expect((await asUser(db, u.emp, `select id from note_remarks`)).rowCount).toBe(1);
    await expect(asUser(db, u.emp, `insert into note_remarks (note_id, author_id, body) values ($1, $2, 'x')`, [shared, u.emp])).rejects.toThrow(/permission denied/);
  });

  it("lets Super Admin delete their own remark", async () => {
    const id = (await backend<{ id: string }>(db, `select id from note_remarks limit 1`)).rows[0].id;
    await expect(asUser(db, u.emp, `select delete_note_remark($1)`, [id])).rejects.toThrow(/Only Super Admin/);
    await asUser(db, u.sa, `select delete_note_remark($1)`, [id]);
    expect((await backend(db, `select id from note_remarks`)).rowCount).toBe(0);
  });
});

describe("Super Admin edits", () => {
  it("lets Super Admin correct a shared note, marks it edited, tells the owner and audits it", async () => {
    await asUser(db, u.sa, `select admin_update_note($1, 'Visited client (Lahore)', 'Signed MoU', current_date, '15:00', true)`, [shared]);
    const r = await backend(db, `select title, body, done, edited_by from personal_notes where id = $1`, [shared]);
    expect(r.rows[0]).toMatchObject({ title: "Visited client (Lahore)", body: "Signed MoU", done: true, edited_by: u.sa });
    const f = await asUser<{ edited_by_name: string }>(db, u.emp, `select edited_by_name from team_notes()`);
    expect(f.rows[0].edited_by_name).toBe("Owner Boss");
    expect((await backend(db, `select count(*)::int as n from notifications where user_id = $1 and kind = 'note.edited'`, [u.emp])).rows[0].n).toBe(1);
    expect((await backend(db, `select count(*)::int as n from audit_logs where action = 'note.edited_by_admin'`)).rows[0].n).toBe(1);
  });

  it("refuses edits from anyone else and edits to notes that do not exist", async () => {
    await expect(asUser(db, u.peer, `select admin_update_note($1, 'x', null, current_date, null, false)`, [shared])).rejects.toThrow(/Only Super Admin/);
    await expect(asUser(db, u.sa, `select admin_update_note($1, 'x', null, current_date, null, false)`, [missing])).rejects.toThrow(/Only shared notes/);
    await expect(asUser(db, u.sa, `select admin_update_note($1, '', null, current_date, null, false)`, [shared])).rejects.toThrow(/title/);
  });

  it("still keeps the notes table itself closed to Super Admin, who reads the team feed instead", async () => {
    expect((await asUser(db, u.sa, `select id from personal_notes`)).rowCount).toBe(0);
  });
});
