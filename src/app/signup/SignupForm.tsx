"use client";

import { useState } from "react";
import Script from "next/script";
import { Eye, EyeOff } from "lucide-react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { signIn } from "next-auth/react";
import { z } from "zod";
import { createTenant } from "@/lib/actions/create-tenant";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import AuthShell from "@/components/AuthShell";

const schema = z.object({
  orgName: z.string().min(2, "Organization name must be at least 2 characters"),
  email: z.string().email("Valid email required"),
  password: z.string().min(8, "Password must be at least 8 characters"),
  confirmPassword: z.string(),
}).refine((data) => data.password === data.confirmPassword, {
  message: "Passwords do not match",
  path: ["confirmPassword"],
});

type FormValues = z.infer<typeof schema>;

type Props = { formToken: string; turnstileSiteKey: string | null };

export default function SignupForm({ formToken, turnstileSiteKey }: Props) {
  const [honeypot, setHoneypot] = useState("");
  const [serverError, setServerError] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({ resolver: zodResolver(schema) });

  const onSubmit = async (values: FormValues, event?: React.BaseSyntheticEvent) => {
    setServerError(null);
    // Turnstile adds this hidden field to the form once the visitor passes.
    const form = event?.target as HTMLFormElement | undefined;
    const turnstileToken = form
      ? new FormData(form).get("cf-turnstile-response")?.toString()
      : undefined;
    const result = await createTenant({
      orgName: values.orgName,
      email: values.email,
      password: values.password,
      formToken,
      website: honeypot || undefined,
      turnstileToken,
      // Start the organization in the signer-up's own time zone; they can
      // change it in the setup wizard or Branding settings.
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    });

    if (!result.success) {
      const firstError = Object.values(result.errors ?? {}).flat()[0];
      setServerError(firstError ?? "Something went wrong. Please try again.");
      // Each Turnstile token works only once.
      (window as Window & { turnstile?: { reset: () => void } }).turnstile?.reset();
      return;
    }

    await signIn("credentials", {
      email: values.email,
      password: values.password,
      redirect: true,
      redirectTo: `/setup/${result.slug}`,
    });
  };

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

              <div className="space-y-1">
                <Label htmlFor="password">Password</Label>
                <div className="relative">
                  <Input
                    id="password"
                    type={showPassword ? "text" : "password"}
                    placeholder="At least 8 characters"
                    className="pr-10"
                    {...register("password")}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute inset-y-0 right-0 flex items-center px-3 text-gray-400 hover:text-gray-600"
                    tabIndex={-1}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
                {errors.password && (
                  <p className="text-xs text-red-500">{errors.password.message}</p>
                )}
              </div>

              <div className="space-y-1">
                <Label htmlFor="confirmPassword">Confirm password</Label>
                <div className="relative">
                  <Input
                    id="confirmPassword"
                    type={showPassword ? "text" : "password"}
                    className="pr-10"
                    {...register("confirmPassword")}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute inset-y-0 right-0 flex items-center px-3 text-gray-400 hover:text-gray-600"
                    tabIndex={-1}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
                {errors.confirmPassword && (
                  <p className="text-xs text-red-500">{errors.confirmPassword.message}</p>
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
                {isSubmitting ? "Creating…" : "Create calendar"}
              </Button>
            </form>
    </AuthShell>
  );
}