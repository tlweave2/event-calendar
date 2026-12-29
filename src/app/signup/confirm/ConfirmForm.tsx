"use client";

import { FormEvent, useState } from "react";
import { signIn } from "next-auth/react";
import { confirmSignup } from "@/lib/actions/signup";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export default function ConfirmForm({ token }: { token: string }) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    const result = await confirmSignup({ token, password });
    if (!result.success) {
      setError(result.error);
      setBusy(false);
      return;
    }
    await signIn("credentials", {
      email: result.email,
      password,
      redirect: true,
      redirectTo: `/setup/${result.slug}`,
    });
  };

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <div className="space-y-1">
        <Label htmlFor="password">Password</Label>
        <Input
          id="password"
          type="password"
          autoComplete="new-password"
          placeholder="At least 8 characters"
          minLength={8}
          required
          autoFocus
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
      </div>
      {error && <p className="text-sm text-red-500">{error}</p>}
      <Button type="submit" className="w-full" disabled={busy}>
        {busy ? "Creating…" : "Create calendar"}
      </Button>
    </form>
  );
}
