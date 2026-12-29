"use server";

import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { createCalendar } from "@/lib/create-calendar";
import { sendSignupEmail } from "@/lib/email";
import { SIGNUP_TOKEN_PREFIX, rememberCalendar } from "@/lib/pending-signup";
import {
  LIMITS,
  canonicalEmail,
  checkFormToken,
  consumeRateLimits,
  getClientIp,
} from "@/lib/spam-guard";
import { verifyTurnstile } from "@/lib/turnstile";

const LINK_MS = 24 * 60 * 60 * 1000;

const calendarSchema = z.object({
  orgName: z.string().trim().min(2, "Organization name must be at least 2 characters").max(255),
  timezone: z.string().max(50).optional(),
});

const requestSchema = calendarSchema.extend({
  email: z.string().email("Valid email required").max(255),
  formToken: z.string().max(200).optional(),
  website: z.string().max(200).optional(),
  turnstileToken: z.string().max(2048).optional(),
});

type Result = { success: true } | { success: false; error: string };

/** Google signup: hold the calendar name until Google confirms who they are. */
export async function startGoogleSignup(input: z.input<typeof calendarSchema>): Promise<Result> {
  const parsed = calendarSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: parsed.error.issues[0].message };
  await rememberCalendar(parsed.data);
  return { success: true };
}

/** Email signup: nothing is created until they click the link. */
export async function requestSignup(input: z.input<typeof requestSchema>): Promise<Result> {
  const parsed = requestSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: parsed.error.issues[0].message };

  const { orgName, timezone, formToken, website, turnstileToken } = parsed.data;
  const email = parsed.data.email.toLowerCase();

  // Deliberately vague, so a bot gets no hint about which check it tripped.
  if (website || checkFormToken(formToken, "signup") !== "ok") {
    return { success: false, error: "That didn't go through. Please reload the page and try again." };
  }

  const ip = await getClientIp();
  if (!(await verifyTurnstile(turnstileToken, ip))) {
    return { success: false, error: "Please complete the verification check and try again." };
  }

  const allowed = await consumeRateLimits([
    { rule: LIMITS.signupPerIp, value: ip },
    { rule: LIMITS.signupPerEmail, value: canonicalEmail(email) },
  ]);
  if (!allowed) {
    return { success: false, error: "Too many signups from here. Please wait a while and try again." };
  }

  const token = `${SIGNUP_TOKEN_PREFIX}${crypto.randomUUID()}`;
  await prisma.verificationToken.create({
    data: {
      identifier: JSON.stringify({ email, orgName, timezone }),
      token,
      expires: new Date(Date.now() + LINK_MS),
    },
  });

  try {
    const base = process.env.NEXTAUTH_URL ?? "http://localhost:3001";
    await sendSignupEmail({
      to: email,
      confirmUrl: `${base}/signup/confirm?token=${encodeURIComponent(token)}`,
    });
  } catch (err) {
    console.error("[signup] could not send confirmation:", err);
    return { success: false, error: "We couldn't send the email. Please try again in a few minutes." };
  }

  return { success: true };
}

export async function confirmSignup(input: {
  token: string;
  password: string;
}): Promise<{ success: true; slug: string; email: string } | { success: false; error: string }> {
  const parsed = z
    .object({
      token: z.string().startsWith(SIGNUP_TOKEN_PREFIX),
      password: z.string().min(8, "Password must be at least 8 characters"),
    })
    .safeParse(input);
  if (!parsed.success) return { success: false, error: parsed.error.issues[0].message };

  const { token, password } = parsed.data;
  const expired = { success: false as const, error: "This link has expired. Please sign up again." };
  const record = await prisma.verificationToken.findUnique({ where: { token } });
  if (!record || record.expires < new Date()) return expired;

  const hashedPassword = await bcrypt.hash(password, 10);
  // Claim the link first, so a double click can't make two calendars.
  const claimed = await prisma.verificationToken.deleteMany({ where: { token } });
  if (claimed.count !== 1) return expired;

  const { email, orgName, timezone } = JSON.parse(record.identifier) as {
    email: string;
    orgName: string;
    timezone?: string;
  };
  // One calendar per email: a second one would make password sign-in ambiguous.
  if (await prisma.user.findFirst({ where: { email }, select: { id: true } })) {
    return { success: false, error: "You already have an account. Please sign in instead." };
  }
  const tenant = await createCalendar({ orgName, email, timezone, hashedPassword });
  return { success: true, slug: tenant.slug, email };
}
