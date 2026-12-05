# Pak British Group TMS

Multi-company task management, HR and employee management for the Pak British Group.
Next.js (App Router) + TypeScript + Tailwind on Vercel, with Supabase for Postgres, Auth,
Storage and Realtime.

> **Status: Phase 1 of 9.** Authentication, role and company authorization, the identity
> database with Row Level Security, Super Admin protection, the audit log and the four role
> portals. See [docs/PLAN.md](docs/PLAN.md) for the architecture and the remaining phases.
> Built from scratch. The earlier zipped app was removed at the owner's request (still in git history before this PR).

## What works in Phase 1

- Sign in, sign out, forgot password, invitation acceptance and password setup (Supabase Auth).
- Routing to the right portal for each role: Super Admin, Admin / Company Head, HR, Employee.
  People holding several roles can switch portals from the profile menu.
- The employee portal stays locked behind the first-login registration gate until HR approves.
- Super Admin: live dashboard, People & roles directory with search, role filter and pagination,
  tamper-proof audit log viewer, and an Integrations page that reports real configuration status.
- Database: companies, departments, profiles, roles, permission catalogue, company/admin/HR
  assignments and company heads, all with RLS. Super Admin protection and audit logging by trigger.

## Requirements

- Node.js 22.12+
- A Supabase project (free tier is fine to start)
- For running database tests locally: PostgreSQL 16 or 17

## Set up a Supabase project

1. Create a project at [supabase.com](https://supabase.com/dashboard). Choose a region near your
   users (for Pakistan, `ap-south-1` Mumbai).
2. Apply the migrations. Either:
   - with the CLI: `npx supabase login`, `npx supabase link --project-ref <ref>`, `npx supabase db push`; or
   - in the dashboard SQL editor, run each file in `supabase/migrations/` in name order.
3. **Authentication > Sign In / Providers**: turn **off** "Allow new users to sign up".
   Accounts are created only by invitation.
4. **Authentication > Policies / Passwords**: minimum length 10, require letters and digits.
5. **Authentication > URL Configuration**:
   - Site URL: your app address, for example `https://tms.example.com`
   - Redirect URLs: add `https://tms.example.com/auth/confirm` (and `http://localhost:3000/auth/confirm` for development)
6. **Authentication > Emails > Templates**: point the links at the app so sign-in happens on the
   server.
   - *Invite user*: `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=invite&next=/set-password`
   - *Reset password*: `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=recovery&next=/set-password`
7. **Authentication > Emails > SMTP**: configure your own SMTP server for production. Supabase's
   built-in sender is rate-limited and meant for testing.
8. Copy the project URL, the publishable key and the secret key from
   **Project Settings > API Keys** into your environment (next section).

## Configure and run locally

```bash
npm install
cp .env.example .env.local   # then fill in the Supabase values
npm run dev                  # http://localhost:3000
```

### Create the first Super Admin

Set `BOOTSTRAP_SUPER_ADMIN_EMAIL` (and optionally `BOOTSTRAP_SUPER_ADMIN_NAME`) in `.env.local`, then:

```bash
npm run bootstrap:super-admin
```

The script sends a Supabase invitation. The person opens the email, chooses a password and lands in
the Super Admin portal. No password is generated or stored by the app. The script refuses to run
once an enabled Super Admin exists; later Super Admins are appointed inside the portal (Phase 2).

Until Phase 2 adds the management screens, other roles and assignments can be granted by a Super
Admin in the Supabase SQL editor, for example:

```sql
insert into public.user_roles (user_id, role) values ('<profile id>', 'hr');
insert into public.hr_assignments (hr_id, company_id) values ('<profile id>', null); -- central HR
```

## Deploy to Vercel

1. Import the GitHub repository in Vercel (framework: Next.js).
2. Add the environment variables from `.env.example` for Production and Preview. Keep
   `SUPABASE_SECRET_KEY` server-only (never prefix it with `NEXT_PUBLIC_`).
3. Set `NEXT_PUBLIC_APP_URL` to the production address and add its `/auth/confirm` URL to the
   Supabase redirect list.
4. Deploy. If the Supabase variables are missing, the app shows a "Setup required" page instead of
   a broken login.

## Tests

```bash
npm test          # unit tests + migration and RLS tests
npm run test:db   # only the database tests
npm run lint
npm run typecheck
npm run build
```

The database tests create a temporary database on the PostgreSQL server in `TEST_DATABASE_URL`,
load a small stub of Supabase's `auth` schema and roles (`supabase/tests/supabase_stub.sql`), apply
every migration, and then run queries as different signed-in users exactly as the Data API would.
They cover, among others:

- RLS enabled on every table; anonymous visitors get nothing
- Employees see only themselves; admins only their companies (and department, if scoped);
  company heads their whole company; central HR every company; company HR only theirs
- Admins and HR cannot modify, demote, suspend or reassign a Super Admin
- Nobody can grant themselves a role; only Super Admins grant roles
- The last Super Admin cannot be removed or suspended
- Employees cannot change their own status, employee ID or verification status
- Cross-company transfers need authority over both companies
- Audit entries are written for role changes and cannot be edited, deleted or truncated
- Suspended accounts lose all access at the database level

CI runs all of this on every pull request (`.github/workflows/ci.yml`).

## Project layout

```
src/app/(auth)        login, forgot password, set password
src/app/(portal)      super-admin, admin, hr, employee portals and /account
src/app/auth          email-link confirmation and sign-out routes
src/app/onboarding    first-login registration gate
src/components        UI kit and portal shell
src/lib/auth          role model and the server-side user context
src/lib/supabase      browser, server, proxy and admin (secret key) clients
supabase/migrations   SQL migrations (schema, helpers, triggers, RLS)
supabase/tests        local-only Supabase stub for database tests
tests                 unit and database tests
docs                  plan, decisions and setup notes
```
