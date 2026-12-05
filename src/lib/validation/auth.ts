import { z } from "zod";

/** Email address or username. */
export const signInSchema = z.object({
  email: z.string().trim().toLowerCase().min(1, "Enter your email or username").max(254),
  password: z.string().min(1, "Enter your password"),
  next: z.string().optional(),
});
export type SignInInput = z.infer<typeof signInSchema>;

export const forgotPasswordSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email("Enter a valid email address")),
});
export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;

export const PASSWORD_RULES = "At least 10 characters, with a letter and a number.";

export const newPassword = z
  .string()
  .min(10, "Use at least 10 characters")
  .max(72, "Use at most 72 characters")
  .regex(/[A-Za-z]/, "Include at least one letter")
  .regex(/\d/, "Include at least one number");

export const setPasswordSchema = z
  .object({
    password: newPassword,
    confirm: z.string(),
  })
  .refine((v) => v.password === v.confirm, { path: ["confirm"], message: "The passwords do not match" });
export type SetPasswordInput = z.infer<typeof setPasswordSchema>;
