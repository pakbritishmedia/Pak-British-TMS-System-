import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { asUser, backend, createTestDb, createUser, type Db } from "./harness";

let db: Db;
const u: Record<string, string> = {};

beforeAll(async () => {
  db = await createTestDb();
  u.emp = await createUser(db, "emp@test.local", ["employee"]);
  u.other = await createUser(db, "other@test.local", ["employee"]);
  u.sa = await createUser(db, "sa@test.local", ["super_admin"]);
  u.peer = await createUser(db, "peer@test.local", ["employee"], "Peer Person");
  u.outsider = await createUser(db, "out@test.local", ["employee"]);
  const A = (await backend<{ id: string }>(db, `insert into companies (name) values ('A') returning id`)).rows[0].id;
  const B = (await backend<{ id: string }>(db, `insert into companies (name) values ('B') returning id`)).rows[0].id;
  for (const id of [u.emp, u.peer]) await backend(db, `insert into company_assignments (user_id, company_id, is_primary) values ($1, $2, true)`, [id, A]);
  await backend(db, `insert into company_assignments (user_id, company_id, is_primary) values ($1, $2, true)`, [u.outsider, B]);
});
afterAll(async () => {
  await db?.close();
});

describe("personal notes", () => {
  it("lets a person add past and scheduled notes for themselves", async () => {
    await asUser(db, u.emp, `insert into personal_notes (title, note_date) values ('Called supplier', current_date - 1)`);
    await asUser(db, u.emp, `insert into personal_notes (title, body, note_date, note_time) values ('Team meeting', 'Agenda', current_date + 2, '10:30')`);
    const r = await asUser(db, u.emp, `select title, user_id from personal_notes order by note_date`);
    expect(r.rows.map((x) => x.title)).toEqual(["Called supplier", "Team meeting"]);
    expect(r.rows.every((x) => x.user_id === u.emp)).toBe(true);
  });

  it("keeps the notes table itself to its owner, even from Super Admin", async () => {
    expect((await asUser(db, u.other, `select id from personal_notes`)).rows).toHaveLength(0);
    expect((await asUser(db, u.sa, `select id from personal_notes`)).rows).toHaveLength(0);
    const upd = await asUser(db, u.other, `update personal_notes set title = 'hacked' returning id`);
    expect(upd.rows).toHaveLength(0);
    const del = await asUser(db, u.sa, `delete from personal_notes returning id`);
    expect(del.rows).toHaveLength(0);
  });

  it("refuses notes written for someone else", async () => {
    await expect(asUser(db, u.other, `insert into personal_notes (user_id, title, note_date) values ($1, 'x', current_date)`, [u.emp])).rejects.toThrow(/row-level security/);
    await expect(asUser(db, u.emp, `update personal_notes set user_id = $1`, [u.other])).rejects.toThrow(/row-level security/);
  });

  it("records when a note is marked done, and clears it when reopened", async () => {
    await asUser(db, u.emp, `update personal_notes set done = true where title = 'Team meeting'`);
    let r = await backend(db, `select done_at from personal_notes where title = 'Team meeting'`);
    expect(r.rows[0].done_at).not.toBeNull();
    await asUser(db, u.emp, `update personal_notes set done = false where title = 'Team meeting'`);
    r = await backend(db, `select done_at from personal_notes where title = 'Team meeting'`);
    expect(r.rows[0].done_at).toBeNull();
  });

  it("lets the owner delete a note and rejects empty titles", async () => {
    await expect(asUser(db, u.emp, `insert into personal_notes (title, note_date) values ('  ', current_date)`)).rejects.toThrow(/check constraint/);
    const del = await asUser(db, u.emp, `delete from personal_notes where title = 'Called supplier' returning id`);
    expect(del.rows).toHaveLength(1);
  });

  it("shows every note, like a status, to colleagues in the same company and Super Admin only", async () => {
    await asUser(db, u.peer, `insert into personal_notes (title, note_date) values ('Out visiting clients today', current_date)`);
    const colleague = await asUser(db, u.emp, `select author, title from shared_notes()`);
    expect(colleague.rows).toEqual([{ author: "Peer Person", title: "Out visiting clients today" }]);
    // Super Admin sees everyone's notes, the colleague's own note is the only one shown back to the peer.
    expect((await asUser(db, u.sa, `select title from shared_notes()`)).rows).toHaveLength(2);
    expect((await asUser(db, u.peer, `select title from shared_notes()`)).rows).toEqual([{ title: "Team meeting" }]); // own notes are not repeated
    expect((await asUser(db, u.outsider, `select title from shared_notes()`)).rows).toHaveLength(0);
    // Being visible never opens a note for editing.
    expect((await asUser(db, u.emp, `update personal_notes set title = 'x' where title = 'Out visiting clients today' returning id`)).rows).toHaveLength(0);
  });

  it("makes every note shared by default and refuses a private one", async () => {
    const mine = await asUser<{ is_shared: boolean }>(db, u.peer, `select is_shared from personal_notes`);
    expect(mine.rows.length).toBeGreaterThan(0);
    expect(mine.rows.every((r) => r.is_shared)).toBe(true);
    await expect(asUser(db, u.peer, `insert into personal_notes (title, note_date, is_shared) values ('Secret', current_date, false)`)).rejects.toThrow(/personal_notes_always_shared/);
    await expect(asUser(db, u.peer, `update personal_notes set is_shared = false`)).rejects.toThrow(/personal_notes_always_shared/);
  });

  it("blocks signed-out visitors", async () => {
    await expect(backend(db, `set local role anon; select * from personal_notes`)).rejects.toThrow(/permission denied/);
    await expect(backend(db, `set local role anon; select * from shared_notes()`)).rejects.toThrow(/permission denied/);
  });

  it("turns notes saved as private before this change into shared ones, keeping their updated time", async () => {
    const file = readFileSync(join(import.meta.dirname, "..", "..", "supabase", "migrations", "20261211100000_notes_always_shared.sql"), "utf8");
    // Put the database back the way it was before the migration: a private note, no constraint.
    await backend(db, `alter table personal_notes drop constraint personal_notes_always_shared`);
    const old = await backend<{ id: string }>(
      db,
      `insert into personal_notes (user_id, title, note_date, is_shared, updated_at) values ($1, 'Old private note', current_date, false, '2026-01-01') returning id`,
      [u.peer],
    );
    await backend(db, file);
    const after = await backend<{ is_shared: boolean; untouched: boolean }>(
      db,
      `select is_shared, updated_at = '2026-01-01'::timestamptz as untouched from personal_notes where id = $1`,
      [old.rows[0].id],
    );
    expect(after.rows[0]).toEqual({ is_shared: true, untouched: true });
    expect((await asUser(db, u.emp, `select title from shared_notes() where title = 'Old private note'`)).rows).toHaveLength(1);
    await expect(backend(db, `insert into personal_notes (user_id, title, note_date, is_shared) values ($1, 'x', current_date, false)`, [u.peer])).rejects.toThrow(/personal_notes_always_shared/);
  });
});
