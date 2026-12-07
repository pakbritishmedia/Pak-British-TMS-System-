import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { asUser, backend, createTestDb, createUser, type Db } from "./harness";

let db: Db;
const u: Record<string, string> = {};

beforeAll(async () => {
  db = await createTestDb();
  u.sa = await createUser(db, "sa@test.local", ["super_admin"]);
  u.emp = await createUser(db, "emp@test.local", ["employee"], "Ali Khan");
  u.peer = await createUser(db, "peer@test.local", ["employee"]);
  u.outsider = await createUser(db, "out@test.local", ["employee"]);
  const A = (await backend<{ id: string }>(db, `insert into companies (name) values ('A') returning id`)).rows[0].id;
  const B = (await backend<{ id: string }>(db, `insert into companies (name) values ('B') returning id`)).rows[0].id;
  for (const id of [u.emp, u.peer]) await backend(db, `insert into company_assignments (user_id, company_id, is_primary) values ($1, $2, true)`, [id, A]);
  await backend(db, `insert into company_assignments (user_id, company_id, is_primary) values ($1, $2, true)`, [u.outsider, B]);
});
afterAll(async () => {
  await db?.close();
});

describe("stories", () => {
  it("lets a person post a text or photo story as themselves only", async () => {
    await asUser(db, u.emp, `insert into status_stories (caption) values ('At the expo today')`);
    await asUser(db, u.emp, `insert into status_stories (caption, image_path) values (null, $1)`, [`${u.emp}/a.jpg`]);
    await expect(asUser(db, u.emp, `insert into status_stories (caption) values ('  ')`)).rejects.toThrow(/check constraint/);
    await expect(asUser(db, u.emp, `insert into status_stories (user_id, caption) values ($1, 'x')`, [u.peer])).rejects.toThrow(/row-level security/);
    await expect(asUser(db, u.emp, `insert into status_stories (image_path) values ($1)`, [`${u.peer}/b.jpg`])).rejects.toThrow(/row-level security/);
    await expect(asUser(db, u.emp, `insert into status_stories (caption, expires_at) values ('x', now() + interval '7 days')`)).rejects.toThrow(/row-level security/);
  });

  it("shows stories to colleagues and Super Admin, with the author's name, and not to outsiders", async () => {
    const feed = await asUser<{ author: string }>(db, u.peer, `select author from story_feed()`);
    expect(feed.rows.map((r) => r.author)).toEqual(["Ali Khan", "Ali Khan"]);
    expect((await asUser(db, u.sa, `select id from story_feed()`)).rowCount).toBe(2);
    expect((await asUser(db, u.outsider, `select id from story_feed()`)).rowCount).toBe(0);
    expect((await asUser(db, u.outsider, `select id from status_stories`)).rowCount).toBe(0);
  });

  it("hides stories after 24 hours", async () => {
    await backend(db, `update status_stories set expires_at = now() - interval '1 minute' where caption = 'At the expo today'`);
    expect((await asUser(db, u.peer, `select id from story_feed()`)).rowCount).toBe(1);
    expect((await asUser(db, u.peer, `select id from status_stories`)).rowCount).toBe(1);
  });

  it("lets the owner or Super Admin remove a story, but not colleagues", async () => {
    expect((await asUser(db, u.peer, `delete from status_stories returning id`)).rowCount).toBe(0);
    expect((await asUser(db, u.sa, `delete from status_stories returning id`)).rowCount).toBeGreaterThan(0);
  });

  it("keeps photos readable only by people who can see the story", async () => {
    await asUser(db, u.emp, `insert into storage.objects (bucket_id, name) values ('status-stories', $1)`, [`${u.emp}/p.jpg`]);
    await expect(asUser(db, u.emp, `insert into storage.objects (bucket_id, name) values ('status-stories', $1)`, [`${u.peer}/p.jpg`])).rejects.toThrow(/row-level security/);
    expect((await asUser(db, u.peer, `select name from storage.objects where bucket_id = 'status-stories'`)).rowCount).toBe(1);
    expect((await asUser(db, u.outsider, `select name from storage.objects where bucket_id = 'status-stories'`)).rowCount).toBe(0);
  });
});
