import { v, type Infer } from "./schema";

export const requiredText = (max = 200) =>
  v
    .string("Required field is missing or too long.")
    .refine(
      (value) => value.trim().length > 0 && value.length <= max,
      "Required field is missing or too long.",
    )
    .transform((value) => value.trim());

export const emailSchema = requiredText(200)
  .transform((value) => value.toLowerCase())
  .refine((value) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value), "Enter a valid email.");

export const passwordSchema = v
  .string("Enter a password of at most 128 characters.")
  .refine(
    (value) => value.length > 0 && value.length <= 128,
    "Enter a password of at most 128 characters.",
  );

export const signInInputSchema = v.object({
  action: v.literal("signin"),
  email: emailSchema,
  password: passwordSchema,
  compactAuth: v.boolean().optional(),
});

export const signUpInputSchema = v.object({
  action: v.enum(["signup", "team-signup"] as const),
  email: emailSchema,
  password: passwordSchema,
  name: requiredText(200),
  storeName: v.string().optional(),
  invite: v.string().optional(),
  compactAuth: v.boolean().optional(),
});

export const requestPasswordResetSchema = v.object({
  email: emailSchema,
});

export const resetPasswordSchema = v.object({
  password: v
    .string("Enter a password of at most 128 characters.")
    .max(128, "Enter a password of at most 128 characters."),
  token: requiredText(500),
});

export type SignInInput = Infer<typeof signInInputSchema>;
export type SignUpInput = Infer<typeof signUpInputSchema>;
export type RequestPasswordResetInput = Infer<typeof requestPasswordResetSchema>;
export type ResetPasswordInput = Infer<typeof resetPasswordSchema>;
