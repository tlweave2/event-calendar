// Stops the site being used to email strangers.
import { LIMITS, canonicalEmail, consumeRateLimits, type RateLimitRule } from "@/lib/spam-guard";

/**
 * Whether a calendar may send this email. Demo calendars are open to anyone
 * without an account, so they never send. Everyone else is capped per inbox.
 */
export async function mayEmail(
  tenant: { isDemoSandbox: boolean },
  recipient: string,
  rule: RateLimitRule = LIMITS.noticePerEmail,
): Promise<boolean> {
  if (tenant.isDemoSandbox) return false;
  return consumeRateLimits([{ rule, value: canonicalEmail(recipient) }]);
}
