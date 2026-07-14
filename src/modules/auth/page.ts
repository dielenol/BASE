import "server-only";

import { redirect } from "next/navigation";

import { AuthenticationError, requireUser } from "@/modules/auth/session";

export async function requirePageUser() {
  try {
    return await requireUser();
  } catch (error) {
    if (error instanceof AuthenticationError) redirect("/sign-in");
    throw error;
  }
}
