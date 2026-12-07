export const APP_ROLES = ["super_admin", "admin", "hr", "employee"] as const;
export type AppRole = (typeof APP_ROLES)[number];

export const ROLE_LABELS: Record<AppRole, string> = {
  super_admin: "Super Admin",
  admin: "Admin / Company Head",
  hr: "HR Department",
  employee: "Employee",
};

/** Base path of each portal, in order of precedence for a person holding several roles. */
export const PORTAL_PATHS: Record<AppRole, string> = {
  super_admin: "/super-admin",
  admin: "/admin",
  hr: "/hr",
  employee: "/employee",
};

export type NavItem = { href: string; label: string; icon: string };

/** Only pages that exist are listed. Each phase adds its pages here. */
export const PORTAL_NAV: Record<AppRole, NavItem[]> = {
  super_admin: [
    { href: "/super-admin", label: "Dashboard", icon: "layout-dashboard" },
    { href: "/super-admin/tasks", label: "Tasks", icon: "list-checks" },
    { href: "/super-admin/companies", label: "Companies", icon: "building" },
    { href: "/super-admin/staff", label: "Admins & HR", icon: "shield" },
    { href: "/super-admin/registrations", label: "Registrations", icon: "clipboard-check" },
    { href: "/super-admin/people", label: "People & roles", icon: "users" },
    { href: "/super-admin/audit-logs", label: "Audit logs", icon: "scroll-text" },
    { href: "/super-admin/integrations", label: "Integrations", icon: "plug" },
    { href: "/attendance", label: "Attendance", icon: "clock" },
    { href: "/performance", label: "Performance", icon: "chart" },
    { href: "/tickets", label: "Tickets", icon: "ticket" },
    { href: "/notes", label: "Notes", icon: "notebook" },
    { href: "/team-notes", label: "Team notes", icon: "megaphone" },
    { href: "/super-admin/settings", label: "Settings", icon: "settings" },
  ],
  admin: [
    { href: "/admin", label: "Dashboard", icon: "layout-dashboard" },
    { href: "/admin/tasks", label: "Tasks", icon: "list-checks" },
    { href: "/admin/employees", label: "Employees", icon: "users" },
    { href: "/attendance", label: "Attendance", icon: "clock" },
    { href: "/performance", label: "Performance", icon: "chart" },
    { href: "/tickets", label: "Tickets", icon: "ticket" },
    { href: "/notes", label: "Notes", icon: "notebook" },
    { href: "/team-notes", label: "Team notes", icon: "megaphone" },
    { href: "/admin/settings", label: "Settings", icon: "settings" },
  ],
  hr: [
    { href: "/hr", label: "HR Dashboard", icon: "layout-dashboard" },
    { href: "/hr/registrations", label: "Registrations", icon: "clipboard-check" },
    { href: "/hr/employees", label: "Employee records", icon: "users" },
    { href: "/hr/tasks", label: "Tasks", icon: "list-checks" },
    { href: "/attendance", label: "Attendance", icon: "clock" },
    { href: "/performance", label: "Performance", icon: "chart" },
    { href: "/tickets", label: "Tickets", icon: "ticket" },
    { href: "/notes", label: "Notes", icon: "notebook" },
    { href: "/team-notes", label: "Team notes", icon: "megaphone" },
  ],
  employee: [
    { href: "/employee", label: "Dashboard", icon: "layout-dashboard" },
    { href: "/employee/tasks", label: "My tasks", icon: "list-checks" },
    { href: "/attendance", label: "Attendance", icon: "clock" },
    { href: "/performance", label: "Performance", icon: "chart" },
    { href: "/tickets", label: "Tickets", icon: "ticket" },
    { href: "/notes", label: "Notes", icon: "notebook" },
    { href: "/team-notes", label: "Team notes", icon: "megaphone" },
  ],
};

/** The portal for a person's highest role, or the no-access page. */
export function portalHome(ctx: { roles: AppRole[] }): string {
  const role = APP_ROLES.find((r) => ctx.roles.includes(r));
  return role ? PORTAL_PATHS[role] : "/no-access";
}
