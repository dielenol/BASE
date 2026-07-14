export function isAllowedGoogleEmail(email: string | null | undefined, allowedEmail: string | undefined) {
  if (!email || !allowedEmail) return false;
  return email.trim().toLowerCase() === allowedEmail.trim().toLowerCase();
}
