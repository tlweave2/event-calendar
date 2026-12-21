/**
 * Whether a signed-in email belongs to an owner of Eventful itself, who can
 * see the owner dashboard across every calendar. Owners are listed in the
 * OWNER_EMAILS environment variable, comma separated.
 */
export function isOwnerEmail(
  email: string | null | undefined,
  ownerEmails: string | undefined = process.env.OWNER_EMAILS,
): boolean {
  if (!email || !ownerEmails) return false;
  const wanted = email.trim().toLowerCase();
  return ownerEmails
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .some((e) => e !== "" && e === wanted);
}
