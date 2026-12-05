# Architecture assessment and phase plan

## 1. What was in the repository

The repository held one file, `pak-british-tms.zip`. At the owner's request it was removed in
this PR and the app is built from scratch (the zip remains in git history). It contained a
working Next.js 16 application (about 7,000 lines) built for an earlier specification:

| Area | Existing app | This specification |
|---|---|---|
| Sign-in | Own password hashing, sessions, TOTP two-step | Supabase Auth, invitations |
| Database access | Drizzle ORM, permission checks in app code only | Supabase Postgres with RLS on every table |
| Files | Saved to the server's disk | Private Supabase Storage with signed URLs |
| Hosting | Long-running Node server | Vercel (serverless) + Supabase Cloud |
| Scope | Employees, tasks, grants, dashboards, reports, audit | Adds onboarding with CNIC, attendance, leave, deductions, tickets with SLA, push, Sheets |
| Deliberate exclusions | Attendance, leave, salary, CNIC | All of these are required |

Its sign-in, permission layer and storage would all have to be replaced to meet this
specification, so the owner chose on 4 December 2026 to **rebuild on Supabase from scratch**.
Ideas from it that may still inform later phases:

- Task workflow and state machine (`src/lib/workflow.ts`, `src/server/services/tasks.ts`)
- Employee vocabulary: categories, employment types, statuses (`src/lib/domain.ts`)
- Report queries and CSV export (`src/server/services/reports.ts`, `src/lib/csv.ts`)
- Dashboard and table layouts (`src/components/*`)
- Policy defaults in its `docs/DECISIONS.md` (review, reminders, separation rules)

## 2. Target architecture

```
Browser ── Next.js (Vercel) ───────────── Supabase
           │ proxy.ts: refresh session      │ Auth (invitations, password reset)
           │ Server Components: read as     │ Postgres + RLS (single source of truth)
           │   the signed-in user (RLS)     │ Storage (private buckets, signed URLs)
           │ Server Actions: validate (Zod),│ Realtime (in-app updates)
           │   check role, then write       │
           │ Secret key: Auth admin only    │
           └ Route handlers: cron, exports ─┴─ Google Sheets API (server only)
```

Principles:

1. **The database enforces access.** Every table has RLS. Roles and company scopes are read
   from tables, never from JWT metadata a user could influence.
2. **Super Admin protection lives in triggers**, so it holds for every path: Data API, RPC,
   server actions and even the service role for role changes.
3. **The secret (service role) key is used only for Auth admin work** (inviting users) and the
   one-time bootstrap. Business writes run as the signed-in user so RLS applies.
4. **Audit by trigger.** Row changes on access-control tables are logged automatically; the log
   cannot be edited or deleted, even by a Super Admin.
5. **Soft deletion** for business records (`status`, `archived_at`); `on delete restrict` on
   foreign keys protects history.

### Role model

| Role | Scope source | Reaches |
|---|---|---|
| Super Admin | `user_roles` | Everything |
| Admin / Company Head | `admin_assignments` (company, optional department), `company_heads` | People assigned to those companies (department-scoped admins: that department only) |
| HR | `hr_assignments` (`company_id` null = central HR) | People in those companies |
| Employee | `company_assignments` | Own records; companies they belong to |

One person has one profile and can hold several roles and several company assignments.

## 3. Phases

| Phase | Scope | Status |
|---|---|---|
| 1 | Next.js + Supabase foundation, Auth (login, reset, invitation, set password), role/company authorization, identity migrations with RLS, Super Admin protection, audit log, role portals, CI | Done (PR 1) |
| 2 | Company, department, Admin and HR management; employee account creation (invite); first-login registration with CNIC/photo upload to private Storage; HR verification; profile/employment tables | Done (PR 2) |
| 3 | Tasks: creation, assignment, per-employee priority order (drag and drop), status workflow, comments, attachments, review, history, archival | **This PR** |
| 4 | Notifications (in-app + Web Push + PWA), announcements with targeting and acknowledgements, Realtime | Next |
| 5 | Attendance: server-timestamped check-in/out, schedules, holidays, late detection, corrections, optional geofence | |
| 6 | HR policies with versions and acknowledgements, leave types/balances/requests, late-arrival deduction proposals and HR review | |
| 7 | Support tickets, 48-hour SLA with pauses, reminders, escalation | |
| 8 | Report generator with custom periods, Recharts drill-down, PDF/Excel export, Google Sheets sync with logs and retry | |
| 9 | Security audit, cross-company RLS test matrix for all modules, responsive QA, Vercel deployment | |

Each phase lands as its own pull request with migrations, RLS tests and working screens. No
navigation item is added before its page works.

## 4. Environment and external setup

All variables are documented in `.env.example`. External steps (Supabase project, email
templates, redirect URLs, bootstrap) are in the README. Google Sheets, Web Push and cron
credentials are only needed from Phases 4 and 8; until then the Integrations page reports them
as "Not configured".

## 5. Decisions and assumptions (to confirm)

- **Cache Components is off.** Every portal page is per-user; rendering on each request rules out
  serving one user's cached data to another.
- **No public sign-up.** Accounts exist only by invitation. `enable_signup` must be off in the
  Supabase project (it is in `supabase/config.jsonc`).
- **Password policy:** at least 10 characters with letters and digits (app and Supabase).
- **Invited accounts can sign in** to set a password and complete registration; suspended and
  deactivated accounts lose all access at the database level.
- **Department-scoped admins** reach only their department; company heads reach the whole company.
- **Only Super Admins create companies and departments** in Phase 1. Admins can place people in
  their own companies.
- **HR changes registration status;** Admins cannot approve registrations.
- **At least one enabled Super Admin must always exist** (enforced by trigger).
- **Times are stored in UTC** and shown in the company's timezone (default `Asia/Karachi`).
