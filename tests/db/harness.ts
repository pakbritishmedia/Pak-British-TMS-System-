/**
 * Test harness for the Supabase migrations and RLS policies.
 * Creates a throwaway database on a plain PostgreSQL server, applies a small
 * Supabase stub (roles + auth schema) and then every migration in order.
 * Queries can run as a specific signed-in user, as anon, or as the trusted backend.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import pg from "pg";

const ROOT = join(import.meta.dirname, "..", "..");
const ADMIN_URL = process.env.TEST_DATABASE_URL ?? "postgres://postgres:postgres@localhost:5432/postgres";

export type Db = {
  pool: pg.Pool;
  close: () => Promise<void>;
};

export async function createTestDb(): Promise<Db> {
  const name = `tms_test_${Date.now()}_${Math.floor(Math.random() * 1e6)}`;
  const admin = new pg.Client({ connectionString: ADMIN_URL });
  await admin.connect();
  await admin.query(`create database ${name}`);
  await admin.end();

  const url = new URL(ADMIN_URL);
  url.pathname = `/${name}`;
  const pool = new pg.Pool({ connectionString: url.toString(), max: 4 });

  const files = [
    join(ROOT, "supabase/tests/supabase_stub.sql"),
    ...readdirSync(join(ROOT, "supabase/migrations"))
      .filter((f) => f.endsWith(".sql"))
      .sort()
      .map((f) => join(ROOT, "supabase/migrations", f)),
  ];
  for (const file of files) {
    try {
      await pool.query(readFileSync(file, "utf8"));
    } catch (error) {
      throw new Error(`Applying ${file} failed: ${(error as Error).message}`);
    }
  }

  return {
    pool,
    close: async () => {
      await pool.end();
      const a = new pg.Client({ connectionString: ADMIN_URL });
      await a.connect();
      await a.query(`drop database if exists ${name} with (force)`);
      await a.end();
    },
  };
}

type Role = "super_admin" | "admin" | "hr" | "employee";

/** Creates an auth user (the trigger creates the profile) and grants roles, as the trusted backend. */
export async function createUser(db: Db, email: string, roles: Role[] = [], fullName = email): Promise<string> {
  const { rows } = await db.pool.query<{ id: string }>(
    `insert into auth.users (email, raw_user_meta_data) values ($1, jsonb_build_object('full_name', $2::text)) returning id`,
    [email, fullName],
  );
  const id = rows[0].id;
  for (const role of roles) {
    await db.pool.query(`insert into public.user_roles (user_id, role) values ($1, $2)`, [id, role]);
  }
  return id;
}

export async function backend<T extends pg.QueryResultRow = pg.QueryResultRow>(db: Db, sql: string, params: unknown[] = []) {
  return db.pool.query<T>(sql, params);
}

async function scoped<T extends pg.QueryResultRow>(
  db: Db,
  role: "authenticated" | "anon" | "service_role",
  claims: Record<string, unknown>,
  sql: string,
  params: unknown[],
) {
  const client = await db.pool.connect();
  try {
    await client.query("begin");
    await client.query(`set local role ${role}`);
    await client.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify(claims)]);
    const result = await client.query<T>(sql, params);
    await client.query("commit");
    return result;
  } catch (error) {
    await client.query("rollback");
    throw error;
  } finally {
    client.release();
  }
}

/** Runs SQL exactly as the Data API would for this signed-in user. */
export function asUser<T extends pg.QueryResultRow = pg.QueryResultRow>(db: Db, userId: string, sql: string, params: unknown[] = []) {
  return scoped<T>(db, "authenticated", { sub: userId, role: "authenticated" }, sql, params);
}

export function asAnon<T extends pg.QueryResultRow = pg.QueryResultRow>(db: Db, sql: string, params: unknown[] = []) {
  return scoped<T>(db, "anon", { role: "anon" }, sql, params);
}
