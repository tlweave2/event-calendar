// What we remember between the signup form and the proof of email: a cookie
// for Google, a verification token for email links.
import crypto from "crypto";
import { cookies } from "next/headers";

export const SIGNUP_TOKEN_PREFIX = "signup.";
const COOKIE = "eventful_signup";
const COOKIE_SECONDS = 10 * 60;

export type PendingCalendar = { orgName: string; timezone?: string };

function sign(value: string): string {
  const secret = process.env.AUTH_SECRET ?? process.env.NEXTAUTH_SECRET ?? "dev-only-signup-secret";
  return crypto.createHmac("sha256", secret).update(`signup-cookie:${value}`).digest("base64url");
}

export async function rememberCalendar(pending: PendingCalendar): Promise<void> {
  const body = Buffer.from(
    JSON.stringify({ ...pending, expires: Date.now() + COOKIE_SECONDS * 1000 }),
  ).toString("base64url");
  (await cookies()).set(COOKIE, `${body}.${sign(body)}`, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: COOKIE_SECONDS,
  });
}

/** Reads and clears the cookie, so it can only create one calendar. */
export async function takeRememberedCalendar(): Promise<PendingCalendar | null> {
  const jar = await cookies();
  const [body, signature] = jar.get(COOKIE)?.value.split(".") ?? [];
  if (!body || !signature) return null;
  jar.delete(COOKIE);

  const expected = Buffer.from(sign(body));
  const given = Buffer.from(signature);
  if (expected.length !== given.length || !crypto.timingSafeEqual(expected, given)) return null;

  const data = JSON.parse(Buffer.from(body, "base64url").toString()) as PendingCalendar & {
    expires: number;
  };
  return data.expires > Date.now() ? { orgName: data.orgName, timezone: data.timezone } : null;
}
