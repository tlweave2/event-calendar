import { connection } from "next/server";
import { googleSignInEnabled } from "@/lib/auth";
import { createFormToken } from "@/lib/spam-guard";
import { turnstileSiteKey } from "@/lib/turnstile";
import SignupForm from "./SignupForm";

export default async function SignupPage() {
  // Render per request: a token baked in at build time would expire.
  await connection();
  return (
    <SignupForm
      formToken={createFormToken("signup")}
      turnstileSiteKey={turnstileSiteKey()}
      googleEnabled={googleSignInEnabled}
    />
  );
}
