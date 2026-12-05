import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { asUser, backend, createTestDb, createUser, type Db } from "./harness";

let db: Db;
const u: Record<string, string> = {};
const ep = "https://fcm.googleapis.com/fcm/send/abc123";
const key = "B".repeat(87);

beforeAll(async () => {
  db = await createTestDb();
  u.a = await createUser(db, "a@test.local", ["employee"]);
  u.b = await createUser(db, "b@test.local", ["employee"]);
});
afterAll(async () => {
  await db?.close();
});

describe("push subscriptions", () => {
  it("saves a device for the signed-in person only, and moves it on a new sign-in", async () => {
    await asUser(db, u.a, `select save_push_subscription($1, $2, 'authsecret123', 'Android')`, [ep, key]);
    expect((await asUser(db, u.a, `select endpoint from push_subscriptions`)).rows).toHaveLength(1);
    expect((await asUser(db, u.b, `select endpoint from push_subscriptions`)).rows).toHaveLength(0);
    await asUser(db, u.b, `select save_push_subscription($1, $2, 'authsecret123', 'Android')`, [ep, key]);
    const r = await backend(db, `select user_id from push_subscriptions where endpoint = $1`, [ep]);
    expect(r.rows[0].user_id).toBe(u.b);
  });

  it("refuses direct writes and non-https endpoints", async () => {
    await expect(asUser(db, u.a, `insert into push_subscriptions (user_id, endpoint, p256dh, auth) values ($1, 'https://x', 'y', 'z')`, [u.a])).rejects.toThrow(/permission denied/);
    await expect(asUser(db, u.a, `select save_push_subscription('http://evil', $1, 'authsecret123')`, [key])).rejects.toThrow(/check constraint/);
  });

  it("only removes your own device", async () => {
    await asUser(db, u.a, `select remove_push_subscription($1)`, [ep]);
    expect((await backend(db, `select count(*)::int as n from push_subscriptions`)).rows[0].n).toBe(1);
    await asUser(db, u.b, `select remove_push_subscription($1)`, [ep]);
    expect((await backend(db, `select count(*)::int as n from push_subscriptions`)).rows[0].n).toBe(0);
  });

  it("stores preferences per person", async () => {
    await asUser(db, u.a, `select set_notification_preferences(true, false, true, true)`);
    const { rows } = await asUser(db, u.a, `select push_attendance from notification_preferences`);
    expect(rows).toEqual([{ push_attendance: false }]);
    expect((await asUser(db, u.b, `select * from notification_preferences`)).rows).toHaveLength(0);
  });

  it("never blocks a notification when dispatch is not configured", async () => {
    await asUser(db, u.a, `select save_push_subscription($1, $2, 'authsecret123')`, [ep, key]);
    await backend(db, `insert into notifications (user_id, kind, title) values ($1, 'test', 'Hello')`, [u.a]);
    expect((await backend(db, `select count(*)::int as n from notifications where user_id = $1`, [u.a])).rows[0].n).toBe(1);
  });

  it("keeps the dispatch config away from app users", async () => {
    await expect(asUser(db, u.a, `select * from private.app_config`)).rejects.toThrow(/permission denied/);
  });
});
