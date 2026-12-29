"use client";

import { useSearchParams } from "next/navigation";
import { signIn } from "next-auth/react";
import { FormEvent, useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import AuthShell from "@/components/AuthShell";
import GoogleMark from "@/components/GoogleMark";

export default function LoginForm({ googleEnabled }: { googleEnabled: boolean }) {
  const searchParams = useSearchParams();
  const error = searchParams.get("error");
  const invited = searchParams.get("invited") === "1";
  const justReset = searchParams.get("reset") === "1";
  const [googleLoading, setGoogleLoading] = useState(false);
  const callbackUrl = searchParams.get("callbackUrl") ?? "/admin";
  const [credLoading, setCredLoading] = useState(false);
  const [credEmail, setCredEmail] = useState("");
  const [credPassword, setCredPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  const handleCredentialsSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setCredLoading(true);
    try {
      await signIn("credentials", {
        email: credEmail,
        password: credPassword,
        redirect: true,
        redirectTo: callbackUrl,
      });
    } catch {
      alert("Login failed");
      setCredLoading(false);
    }
  };

  return (
    <AuthShell
      title="Sign in"
      footer={
        <>
          New to Eventful?{" "}
          <a href="/signup" className="font-medium text-gray-900 underline">
            Start a calendar
          </a>
        </>
      }
    >
        <div className="space-y-4">
          {invited && !error && (
            <div className="border-l-2 border-gray-900 bg-white px-3 py-2 text-sm text-gray-700">
              Invitation accepted. Sign in with the email address it was sent to
              {googleEnabled ? ", using Google if that address is a Google account." : "."}
            </div>
          )}

          {error && (
            <div className="border-l-2 border-red-700 bg-red-50 px-3 py-2 text-sm text-red-800">
              {errorMessage(error)}
            </div>
          )}

          {justReset && !error && (
            <div className="border-l-2 border-gray-900 bg-white px-3 py-2 text-sm text-gray-700">
              Password updated. Sign in with your new password.
            </div>
          )}

          {googleEnabled && (
            <>
              <button
                type="button"
                onClick={() => {
                  setGoogleLoading(true);
                  signIn("google", { redirectTo: callbackUrl });
                }}
                disabled={googleLoading}
                className="flex w-full items-center justify-center gap-2 rounded border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-900 hover:border-gray-900 disabled:opacity-60"
              >
                <GoogleMark />
                {googleLoading ? "Redirecting…" : "Continue with Google"}
              </button>
              <div className="flex items-center gap-3 text-xs text-gray-500">
                <span className="h-px flex-1 bg-gray-200" />
                or use your password
                <span className="h-px flex-1 bg-gray-200" />
              </div>
            </>
          )}

          <form onSubmit={handleCredentialsSubmit} className="space-y-4">
            <div className="space-y-1">
              <Label htmlFor="email">Email address</Label>
              <Input
                id="email"
                type="email"
                placeholder="you@organization.org"
                value={credEmail}
                onChange={(e) => setCredEmail(e.target.value)}
                required
                autoFocus
              />
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <Label htmlFor="password">Password</Label>
                <a href="/admin/forgot-password" className="text-xs text-gray-500 underline hover:text-gray-900">
                  Forgot password?
                </a>
              </div>
              <div className="relative">
                <Input
                  id="password"
                  type={showPassword ? "text" : "password"}
                  value={credPassword}
                  onChange={(e) => setCredPassword(e.target.value)}
                  required
                  className="pr-10"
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
            </div>

            <Button
              type="submit"
              className="w-full"
              disabled={credLoading}
            >
              {credLoading ? "Signing in…" : "Sign in"}
            </Button>
          </form>
        </div>
    </AuthShell>
  );
}

function errorMessage(error: string): string {
  switch (error) {
    case "NoAccount":
      return "There's no Eventful account for that Google address. Ask the calendar's owner to invite you, or start a new calendar.";
    case "GoogleUnverified":
      return "Google hasn't verified that email address, so we can't use it to sign you in.";
    case "OAuthSignin":
    case "OAuthCallback":
    case "OAuthAccountNotLinked":
    case "AccessDenied":
      return "Google sign-in didn't complete. Please try again.";
    case "MissingCSRF":
      return "Something went wrong. Please try again.";
    default:
      return "Invalid email or password. Please try again.";
  }
}
