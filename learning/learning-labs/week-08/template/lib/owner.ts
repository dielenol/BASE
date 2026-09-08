import { auth } from "@clerk/nextjs/server";
import { redirect } from "next/navigation";
import { AccessError, authorizeOwner } from "./owner-policy";

export async function requireOwner() {
  if (
    !process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY ||
    !process.env.CLERK_SECRET_KEY
  )
    throw new AccessError(503);
  const { userId } = await auth();
  // Deliberately no AUTH_BYPASS branch in either development or production.
  return authorizeOwner(userId, process.env.WORKSHOP_OWNER_USER_ID);
}

export async function requirePageOwner() {
  try {
    return await requireOwner();
  } catch (error) {
    if (!(error instanceof AccessError)) throw error;
    if (error.status === 401) redirect("/sign-in");
    if (error.status === 403) redirect("/unauthorized");
    redirect("/configuration");
  }
}

export function accessErrorResponse(error: unknown) {
  if (!(error instanceof AccessError)) throw error;
  return Response.json({ error: error.message }, { status: error.status });
}
