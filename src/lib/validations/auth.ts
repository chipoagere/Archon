import { z } from "zod";

export const loginSchema = z.object({
  email: z.string().email({ message: "Please enter a valid email address" }),
  password: z.string().min(1, { message: "Password is required" }),
});

export type LoginInput = z.infer<typeof loginSchema>;

export const signupSchema = z
  .object({
    name: z.string().min(2, { message: "Name must be at least 2 characters long" }),
    email: z.string().email({ message: "Please enter a valid email address" }),
    // Must match `minPasswordLength` in src/lib/auth/auth.ts. If the client
    // accepts a shorter password than Better-Auth does, the user gets a form
    // that validates and then fails server-side with no useful message.
    password: z
      .string()
      .min(12, { message: "Password must be at least 12 characters long" })
      .max(128, { message: "Password must be at most 128 characters long" }),
    confirmPassword: z.string(),
    terms: z.boolean().refine((val) => val === true, {
      message: "You must accept the terms and conditions",
    }),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "Passwords do not match",
    path: ["confirmPassword"],
  });

export type SignupInput = z.infer<typeof signupSchema>;

export const forgotPasswordSchema = z.object({
  email: z.string().email({ message: "Please enter a valid email address" }),
});

export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;

export const resetPasswordSchema = z
  .object({
    // Kept in step with signupSchema and auth.ts `minPasswordLength`.
    password: z
      .string()
      .min(12, { message: "Password must be at least 12 characters long" })
      .max(128, { message: "Password must be at most 128 characters long" }),
    confirmPassword: z.string(),
    token: z.string().min(1, { message: "Invalid token" }),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "Passwords do not match",
    path: ["confirmPassword"],
  });

export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;