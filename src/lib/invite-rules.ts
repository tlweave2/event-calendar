/**
 * Who may invite whom. Owners can invite anyone. Admins can invite admins and
 * editors, but can't create owners or change an existing owner (accepting an
 * invite overwrites the role). Editors can't invite.
 */
export function canInvite(
  inviter: string | undefined,
  invited: string,
  current?: string,
): boolean {
  if (inviter === "OWNER") return true;
  return inviter === "ADMIN" && invited !== "OWNER" && current !== "OWNER";
}
