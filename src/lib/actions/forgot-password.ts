"use server";

import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { z } from "zod";
import { sendPasswordResetEmail } from "@/lib/email";
import { LIMITS, canonicalEmail, consumeRateLimits, getClientIp } from "@/lib/spam-guard";

const RESET_TOKEN_PREFIX = "reset.";
const EXPIRY_MS = 1000 * 60 * 60; // 1 hour

function getResetBaseUrl() {
  return process.env.NEXTAUTH_URL ?? "http://localhost:3001";
}

const requestSchema = z.object({ email: z.string().email() });

/**
 * Always succeeds from the caller's point of view, whether or not the email
 * has an account - otherwise the response would reveal which emails are
 * registered.
 */
export async function requestPasswordReset(input: { email: string }): Promise<void> {
  const parsed = requestSchema.safeParse(input);
  if (!parsed.success) return;

  const email = parsed.data.email.trim().toLowerCase();
  // Silently drop repeats, so this can't be used to flood someone's inbox.
  const allowed = await consumeRateLimits([
    { rule: LIMITS.resetPerIp, value: await getClientIp() },
    { rule: LIMITS.resetPerEmail, value: canonicalEmail(email) },
  ]);
  if (!allowed) return;

  // A single email can own a user row on more than one tenant; the reset
  // token covers all of them, same as login already does by email alone.
  const user = await prisma.user.findFirst({ where: { email }, select: { email: true } });
  if (!user) return;

  const token = `${RESET_TOKEN_PREFIX}${crypto.randomUUID()}`;
  await prisma.verificationToken.create({
    data: { identifier: email, token, expires: new Date(Date.now() + EXPIRY_MS) },
  });

  await sendPasswordResetEmail({
    to: email,
    resetUrl: `${getResetBaseUrl()}/admin/reset-password?token=${encodeURIComponent(token)}`,
  });
}

const resetSchema = z.object({
  token: z.string().min(1),
  password: z.string().min(8, "Password must be at least 8 characters"),
});

export async function resetPassword(
  input: { token: string; password: string },
): Promise<{ success: boolean; error?: string }> {
  const parsed = resetSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: parsed.error.flatten().fieldErrors.password?.[0] ?? "Invalid request." };
  }

  const { token, password } = parsed.data;
  if (!token.startsWith(RESET_TOKEN_PREFIX)) {
    return { success: false, error: "This reset link is invalid." };
  }

  const record = await prisma.verificationToken.findUnique({ where: { token } });
  if (!record || record.expires < new Date()) {
    return { success: false, error: "This reset link has expired. Request a new one." };
  }

  const email = record.identifier;
  const hashedPassword = await bcrypt.hash(password, 10);

  await prisma.$transaction([
    prisma.user.updateMany({ where: { email }, data: { password: hashedPassword } }),
    prisma.verificationToken.delete({ where: { token } }),
  ]);

  return { success: true };
}
