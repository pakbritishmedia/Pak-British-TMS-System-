import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { asUser, backend, createTestDb, createUser, type Db } from "./harness";

let db: Db;
const u: Record<string, string> = {};
const verify = async (who: string, pin: string) => (await asUser(db, who, `select * from verify_app_pin($1)`, [pin])).rows[0];

beforeAll(async () => {
  db = await createTestDb();
  u.a = await createUser(db, "a@test.local", ["employee"]);
  u.b = await createUser(db, "b@test.local", ["super_admin"]);
});
afterAll(async () => {
  await db?.close();
});

describe("app PIN", () => {
  it("rejects PINs that are not 4 digits or are too easy", async () => {
    for (const pin of ["123", "12345", "abcd", "1111", "1234", "4321"]) {
      await expect(asUser(db, u.a, `select set_app_pin($1)`, [pin])).rejects.toThrow(/4 digits|too easy/);
    }
  });

  it("stores only a hash, never the PIN, and hides it from everyone", async () => {
    await asUser(db, u.a, `select set_app_pin('2580')`);
    const row = (await backend(db, `select pin_hash from app_pins where user_id = $1`, [u.a])).rows[0];
    expect(row.pin_hash).not.toContain("2580");
    expect(row.pin_hash).toMatch(/^\$2[aby]\$/);
    await expect(asUser(db, u.b, `select * from app_pins`)).rejects.toThrow(/permission denied/);
    expect((await asUser(db, u.a, `select has_app_pin() as h`)).rows[0].h).toBe(true);
    expect((await asUser(db, u.b, `select has_app_pin() as h`)).rows[0].h).toBe(false);
  });

  it("unlocks with the right PIN and counts wrong tries", async () => {
    expect(await verify(u.a, "2580")).toEqual({ result: "ok", tries_left: 5 });
    expect(await verify(u.a, "0000")).toEqual({ result: "wrong", tries_left: 4 });
    expect(await verify(u.a, "2580")).toEqual({ result: "ok", tries_left: 5 }); // a right PIN resets the count
  });

  it("wipes the PIN after 5 wrong tries, so the password is needed again", async () => {
    for (let i = 4; i >= 1; i--) expect(await verify(u.a, "9999")).toEqual({ result: "wrong", tries_left: i });
    expect(await verify(u.a, "9999")).toEqual({ result: "locked", tries_left: 0 });
    expect((await asUser(db, u.a, `select has_app_pin() as h`)).rows[0].h).toBe(false);
    expect(await verify(u.a, "2580")).toEqual({ result: "locked", tries_left: 0 });
  });

  it("lets a person remove only their own PIN", async () => {
    await asUser(db, u.a, `select set_app_pin('2580')`);
    await asUser(db, u.b, `select remove_app_pin()`);
    expect((await asUser(db, u.a, `select has_app_pin() as h`)).rows[0].h).toBe(true);
    await asUser(db, u.a, `select remove_app_pin()`);
    expect((await asUser(db, u.a, `select has_app_pin() as h`)).rows[0].h).toBe(false);
  });

  it("is closed to signed-out visitors", async () => {
    await expect(backend(db, `set local role anon; select set_app_pin('2580')`)).rejects.toThrow(/permission denied/);
    await expect(backend(db, `set local role anon; select * from verify_app_pin('2580')`)).rejects.toThrow(/permission denied/);
  });
});
