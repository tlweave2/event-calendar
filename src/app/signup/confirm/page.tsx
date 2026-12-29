import { prisma } from "@/lib/prisma";
import AuthShell from "@/components/AuthShell";
import { SIGNUP_TOKEN_PREFIX } from "@/lib/pending-signup";
import ConfirmForm from "./ConfirmForm";

export default async function ConfirmSignupPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const { token } = await searchParams;
  const record = token?.startsWith(SIGNUP_TOKEN_PREFIX)
    ? await prisma.verificationToken.findUnique({ where: { token } })
    : null;

  if (!token || !record || record.expires < new Date()) {
    return (
      <AuthShell title="This link has expired">
        <a href="/signup" className="font-medium text-gray-900 underline">
          Sign up again
        </a>
      </AuthShell>
    );
  }

  const { email, orgName } = JSON.parse(record.identifier) as { email: string; orgName: string };
  if (await prisma.user.findFirst({ where: { email }, select: { id: true } })) {
    return (
      <AuthShell title="You already have an account" subtitle={email}>
        <a href="/admin/login" className="font-medium text-gray-900 underline">
          Sign in
        </a>
      </AuthShell>
    );
  }

  return (
    <AuthShell title="Choose a password" subtitle={`${orgName}, signing in as ${email}`}>
      <ConfirmForm token={token} />
    </AuthShell>
  );
}
