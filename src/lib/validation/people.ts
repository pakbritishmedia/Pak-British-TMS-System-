import { z } from "zod";
import { newPassword } from "./auth";

const optionalText = (max = 200) =>
  z.string().trim().max(max).optional().transform((v) => (v ? v : undefined));
const optionalUuid = z
  .string()
  .optional()
  .transform((v) => (v ? v : undefined))
  .pipe(z.uuid().optional());

export const EMPLOYMENT_TYPES = ["permanent", "contract", "part_time", "intern", "probation", "consultant", "other"] as const;
export const EMPLOYMENT_TYPE_LABELS: Record<(typeof EMPLOYMENT_TYPES)[number], string> = {
  permanent: "Permanent",
  contract: "Contract",
  part_time: "Part-time",
  intern: "Intern",
  probation: "Probation",
  consultant: "Consultant",
  other: "Other",
};

export const inviteSchema = z
  .object({
    role: z.enum(["employee", "admin", "hr"]),
    fullName: z.string().trim().min(2, "Enter the full name").max(120),
    email: z.string().trim().toLowerCase().pipe(z.email("Enter a valid email")),
    employeeCode: optionalText(40),
    username: optionalText(40).pipe(z.string().regex(/^[a-z0-9._-]+$/i, "Letters, numbers, dot, dash or underscore").optional()),
    companyId: optionalUuid,
    departmentId: optionalUuid,
    designation: optionalText(120),
    employmentType: z.enum(EMPLOYMENT_TYPES).default("permanent"),
    joiningDate: z
      .string()
      .optional()
      .transform((v) => (v ? v : undefined))
      .pipe(z.iso.date("Use a valid date").optional()),
    hrScope: z.enum(["central", "company"]).default("company"),
    /** "email": send an invitation link. "password": create the account now with this password. */
    access: z.enum(["email", "password"]).default("email"),
    password: z.string().optional(),
  })
  .superRefine((v, ctx) => {
    if (v.access === "password") {
      const r = newPassword.safeParse(v.password ?? "");
      if (!r.success) ctx.addIssue({ code: "custom", path: ["password"], message: r.error.issues[0]?.message ?? "Choose a password" });
    }
    const needsCompany = v.role !== "hr" || v.hrScope === "company";
    if (needsCompany && !v.companyId) ctx.addIssue({ code: "custom", path: ["companyId"], message: "Choose a company" });
  });
export type InviteInput = z.input<typeof inviteSchema>;

export const companySchema = z.object({
  name: z.string().trim().min(2, "Enter the company name").max(150),
  code: optionalText(20),
  legalName: optionalText(200),
  email: z
    .string()
    .trim()
    .optional()
    .transform((v) => (v ? v : undefined))
    .pipe(z.email("Enter a valid email").optional()),
  phone: optionalText(40),
  address: optionalText(300),
  timezone: z.string().trim().min(1).default("Asia/Karachi"),
});
export type CompanyInput = z.input<typeof companySchema>;

export const departmentSchema = z.object({
  companyId: z.uuid(),
  name: z.string().trim().min(2, "Enter a department name").max(100),
  code: optionalText(20),
});

export const CNIC_PATTERN = /^\d{5}-\d{7}-\d$/;

export const registrationSchema = z.object({
  full_name: z.string().trim().min(2, "Enter your full name").max(120),
  father_name: z.string().trim().min(2, "Enter your father's name").max(120),
  cnic: z.string().trim().regex(CNIC_PATTERN, "Use the format 12345-1234567-1"),
  phone: z.string().trim().regex(/^[+0-9 -]{7,20}$/, "Enter a valid phone number"),
  personal_email: z
    .string()
    .trim()
    .optional()
    .transform((v) => (v ? v : undefined))
    .pipe(z.email("Enter a valid email").optional()),
  date_of_birth: z
    .string()
    .optional()
    .transform((v) => (v ? v : undefined))
    .pipe(z.iso.date("Use a valid date").optional()),
  address: z.string().trim().min(5, "Enter your address").max(300),
  emergency_name: z.string().trim().min(2, "Enter a contact name").max(120),
  emergency_relationship: z.string().trim().max(60).optional(),
  emergency_phone: z.string().trim().regex(/^[+0-9 -]{7,20}$/, "Enter a valid phone number"),
});
export type RegistrationInput = z.input<typeof registrationSchema>;

/** Drafts may be incomplete, so every field is optional but still length-limited. */
export const registrationDraftSchema = registrationSchema.partial().extend({
  cnic: z
    .string()
    .trim()
    .optional()
    .refine((v) => !v || CNIC_PATTERN.test(v), "Use the format 12345-1234567-1"),
});

export const reviewSchema = z
  .object({
    userId: z.uuid(),
    decision: z.enum(["approved", "returned"]),
    comment: z.string().trim().max(1000).optional(),
  })
  .refine((v) => v.decision === "approved" || (v.comment && v.comment.length > 2), {
    path: ["comment"],
    message: "Say what needs correcting",
  });

export const DOCUMENT_TYPES = ["photo", "cnic_front", "cnic_back", "other"] as const;
export const DOCUMENT_LABELS: Record<(typeof DOCUMENT_TYPES)[number], string> = {
  photo: "Profile photograph",
  cnic_front: "CNIC front",
  cnic_back: "CNIC back",
  other: "Additional document",
};
export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
export const ALLOWED_UPLOAD_TYPES = ["image/jpeg", "image/png", "image/webp", "application/pdf"];

export const ACCOUNT_STATUSES = ["invited", "active", "suspended", "deactivated"] as const;
export const ACCOUNT_STATUS_LABELS: Record<(typeof ACCOUNT_STATUSES)[number], string> = {
  invited: "Invited (has not signed in yet)",
  active: "Active",
  suspended: "Suspended (cannot sign in)",
  deactivated: "Deactivated (left the organisation)",
};

/** Super Admin edit of a person's account details. */
export const personEditSchema = z.object({
  userId: z.uuid(),
  fullName: z.string().trim().min(2, "Enter the full name").max(120),
  email: z.string().trim().toLowerCase().pipe(z.email("Enter a valid email")),
  employeeCode: optionalText(40),
  username: optionalText(40).pipe(z.string().regex(/^[a-z0-9._-]+$/i, "Letters, numbers, dot, dash or underscore").optional()),
  phone: optionalText(40),
  accountStatus: z.enum(ACCOUNT_STATUSES),
  companyId: optionalUuid,
  departmentId: optionalUuid,
  designation: optionalText(120),
  employmentType: z.enum(EMPLOYMENT_TYPES).optional(),
  joiningDate: z
    .string()
    .optional()
    .transform((v) => (v ? v : undefined))
    .pipe(z.iso.date("Use a valid date").optional()),
});
export type PersonEditInput = z.input<typeof personEditSchema>;

export const adminPasswordSchema = z.object({ userId: z.uuid(), password: newPassword });
