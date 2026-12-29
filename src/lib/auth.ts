import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import Google from "next-auth/providers/google";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { Role } from "@generated/prisma/enums";
import { createCalendar } from "@/lib/create-calendar";
import { takeRememberedCalendar } from "@/lib/pending-signup";

const isDev = process.env.NODE_ENV === "development";
const adminLoginEmail = (process.env.ADMIN_LOGIN_EMAIL ?? "admin@test.com").toLowerCase();
const adminLoginPassword = process.env.ADMIN_LOGIN_PASSWORD;

/**
 * Google sign-in is offered only when both credentials are configured
 * (AUTH_GOOGLE_ID / AUTH_GOOGLE_SECRET, read automatically by Auth.js).
 */
export const googleSignInEnabled = Boolean(
  process.env.AUTH_GOOGLE_ID && process.env.AUTH_GOOGLE_SECRET,
);

/**
 * The Eventful user a Google sign-in maps to. Mirrors the password login:
 * if the same email is on several calendars, prefer the account that owns a
 * password (the one who created a calendar), then the oldest.
 */
function findUserForGoogleEmail(email: string) {
  return prisma.user.findFirst({
    where: { email: email.toLowerCase() },
    orderBy: [{ password: { sort: "asc", nulls: "last" } }, { createdAt: "asc" }],
    select: { id: true, tenantId: true, role: true },
  });
}

function hasSessionFields(user: unknown): user is { tenantId: string; role: Role } {
  if (!user || typeof user !== "object") return false;
  const candidate = user as Record<string, unknown>;
  return typeof candidate.tenantId === "string" && typeof candidate.role === "string";
}

export const { handlers, auth, signIn, signOut } = NextAuth({
  session: {
    strategy: "jwt",
  },

  providers: [
    ...(googleSignInEnabled ? [Google] : []),
    Credentials({
      name: isDev ? "Dev Login" : "Admin Login",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },
      async authorize(credentials) {
        const email = (credentials?.email as string | undefined)?.trim().toLowerCase();
        const password = credentials?.password as string | undefined;
        if (!email || !password) return null;

        // Prefer accounts with a real password (owner-created) over seeded/invited accounts.
        // If the same email exists on multiple tenants, this ensures the real account wins.
        let user = await prisma.user.findFirst({
          where: { email, password: { not: null } },
          select: {
            id: true,
            email: true,
            name: true,
            tenantId: true,
            role: true,
            password: true,
          },
        });

        if (!user) {
          user = await prisma.user.findFirst({
            where: { email },
            select: {
              id: true,
              email: true,
              name: true,
              tenantId: true,
              role: true,
              password: true,
            },
          });
        }

        if (!user) {
          console.log("[auth] no user found for:", email);
          return null;
        }

        if (user.password) {
          // Tenant owner with a stored password - verify it with bcrypt.
          const valid = await bcrypt.compare(password, user.password);
          if (!valid) return null;
        } else {
          // Legacy/seeded user with no stored password - fall back to env-based check.
          // In dev, skip the env check so seeded users can still log in without env vars.
          if (!isDev) {
            if (!adminLoginPassword) {
              console.error("[auth] ADMIN_LOGIN_PASSWORD is not configured");
              return null;
            }
            if (email !== adminLoginEmail || password !== adminLoginPassword) return null;
          }
        }

        // Without this the owner dashboard shows password users as never signed in.
        await prisma.user
          .update({ where: { id: user.id }, data: { lastLogin: new Date() } })
          .catch(() => {});

        return {
          id: user.id,
          email: user.email,
          name: user.name ?? undefined,
          tenantId: user.tenantId,
          role: user.role,
        };
      },
    }),
  ],

  callbacks: {
    async redirect({ url, baseUrl }) {
      // Only allow redirects to this app's own origin.
      if (url.startsWith("/")) return `${baseUrl}${url}`;
      if (new URL(url).origin === baseUrl) return url;
      return `${baseUrl}/admin`;
    },

    // Google signs in people who already have an Eventful account. It creates a
    // calendar only when the signup page asked for one (the signed cookie).
    async signIn({ account, profile }) {
      if (account?.provider !== "google") return true;
      if (!profile?.email || profile.email_verified !== true) {
        return "/admin/login?error=GoogleUnverified";
      }
      const pending = await takeRememberedCalendar();
      const user = await findUserForGoogleEmail(profile.email);
      if (!user && pending) {
        await createCalendar({ ...pending, email: profile.email });
        return true;
      }
      return user ? true : "/admin/login?error=NoAccount";
    },

    async jwt({ token, user, account }) {
      if (account?.provider === "google" && token.email) {
        const dbUser = await findUserForGoogleEmail(token.email);
        if (dbUser) {
          token.sub = dbUser.id;
          token.tenantId = dbUser.tenantId;
          token.role = dbUser.role;
          await prisma.user
            .update({ where: { id: dbUser.id }, data: { lastLogin: new Date() } })
            .catch(() => {});
        }
        return token;
      }

      // On sign-in, user object is present - persist to token
      if (user) {
        token.sub = user.id;
        if (hasSessionFields(user)) {
          token.tenantId = user.tenantId;
          token.role = user.role;
        }
      }
      return token;
    },

    async session({ session, token }) {
      if (token) {
        if (token.sub) session.user.id = token.sub;
        if (typeof token.tenantId === "string") {
          session.user.tenantId = token.tenantId;
        }
        if (typeof token.role === "string") {
          session.user.role = token.role as Role;
        }
      }
      return session;
    },
  },

  pages: {
    signIn: "/admin/login",
    verifyRequest: "/admin/login?verify=1",
  },
});
