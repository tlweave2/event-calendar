"use client";

import { useState } from "react";
import Script from "next/script";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { signIn } from "next-auth/react";
import { z } from "zod";
import { requestSignup, startGoogleSignup } from "@/lib/actions/signup";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import AuthShell from "@/components/AuthShell";
import GoogleMark from "@/components/GoogleMark";

const schema = z.object({
  orgName: z.string().min(2, "Organization name must be at least 2 characters"),
  email: z.string().email("Valid email required"),
});

type FormValues = z.infer<typeof schema>;

// Start the organization in the signer-up's own time zone; they can change it
// in the setup wizard or Branding settings.
const browserTimeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

type Props = { formToken: string; turnstileSiteKey: string | null; googleEnabled: boolean };

export default function SignupForm({ formToken, turnstileSiteKey, googleEnabled }: Props) {
  const [honeypot, setHoneypot] = useState("");
  const [serverError, setServerError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [googleLoading, setGoogleLoading] = useState(false);

  const {
    register,
    handleSubmit,
    trigger,
    getValues,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({ resolver: zodResolver(schema) });

  const continueWithGoogle = async () => {
    setServerError(null);
    if (!(await trigger("orgName"))) return;
    setGoogleLoading(true);
    const result = await startGoogleSignup({
      orgName: getValues("orgName"),
      timezone: browserTimeZone(),
    });
    if (!result.success) {
      setServerError(result.error);
      setGoogleLoading(false);
      return;
    }
    await signIn("google", { redirectTo: "/signup/complete" });
  };

  const onSubmit = async (values: FormValues, event?: React.BaseSyntheticEvent) => {
    setServerError(null);
    // Turnstile adds this hidden field to the form once the visitor passes.
    const form = event?.target as HTMLFormElement | undefined;
    const turnstileToken = form
      ? new FormData(form).get("cf-turnstile-response")?.toString()
      : undefined;

    const result = await requestSignup({
      ...values,
      formToken,
      website: honeypot || undefined,
      turnstileToken,
      timezone: browserTimeZone(),
    });

    if (!result.success) {
      setServerError(result.error);
      // Each Turnstile token works only once.
      (window as Window & { turnstile?: { reset: () => void } }).turnstile?.reset();
      return;
    }
    setSentTo(values.email);
  };

  if (sentTo) {
    return (
      <AuthShell
        title="Check your email"
        subtitle={`We sent a link to ${sentTo}. Click it to finish creating your calendar.`}
      >
        <p className="text-sm text-gray-600">
          Nothing there? Check your spam folder. The link works for 24 hours.
        </p>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title="Start a calendar"
      subtitle="Free, with everything included. No card needed."
      footer={
        <>
          Already have an account?{" "}
          <a href="/admin/login" className="font-medium text-gray-900 underline">
            Sign in
          </a>
        </>
      }
    >
            <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
              {/* Spam trap: hidden from people and screen readers, but bots fill it in. */}
              <div aria-hidden="true" className="absolute -left-[10000px] h-px w-px overflow-hidden">
                <label htmlFor="website">Leave this empty</label>
                <input
                  id="website"
                  name="website"
                  type="text"
                  tabIndex={-1}
                  autoComplete="off"
                  value={honeypot}
                  onChange={(e) => setHoneypot(e.target.value)}
                />
              </div>

              <div className="space-y-1">
                <Label htmlFor="orgName">Organization name</Label>
                <Input
                  id="orgName"
                  placeholder="Downtown Arts Council"
                  autoFocus
                  {...register("orgName")}
                />
                {errors.orgName && (
                  <p className="text-xs text-red-500">{errors.orgName.message}</p>
                )}
              </div>

              {googleEnabled && (
                <>
                  <button
                    type="button"
                    onClick={continueWithGoogle}
                    disabled={googleLoading}
                    className="flex w-full items-center justify-center gap-2 rounded bg-gray-900 px-4 py-2.5 text-sm font-medium text-white hover:bg-gray-700 disabled:opacity-60"
                  >
                    <GoogleMark />
                    {googleLoading ? "Redirecting…" : "Continue with Google"}
                  </button>
                  <div className="flex items-center gap-3 text-xs text-gray-500">
                    <span className="h-px flex-1 bg-gray-200" />
                    or use your email
                    <span className="h-px flex-1 bg-gray-200" />
                  </div>
                </>
              )}

              <div className="space-y-1">
                <Label htmlFor="email">Your email</Label>
                <Input
                  id="email"
                  type="email"
                  placeholder="you@organization.org"
                  {...register("email")}
                />
                {errors.email && (
                  <p className="text-xs text-red-500">{errors.email.message}</p>
                )}
              </div>

              {turnstileSiteKey && (
                <>
                  <Script src="https://challenges.cloudflare.com/turnstile/v0/api.js" />
                  <div className="cf-turnstile" data-sitekey={turnstileSiteKey} />
                </>
              )}

              {serverError && <p className="text-sm text-red-500">{serverError}</p>}

              <Button type="submit" className="w-full" disabled={isSubmitting}>
                {isSubmitting ? "Sending…" : "Email me a link"}
              </Button>
            </form>
    </AuthShell>
  );
}