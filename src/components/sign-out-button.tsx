"use client";

import { LogOut } from "lucide-react";
import { signOut } from "next-auth/react";
import { useTransition } from "react";

import { Button } from "@/components/ui/button";

export function SignOutButton() {
  const [pending, startTransition] = useTransition();

  function handleSignOut() {
    startTransition(async () => {
      navigator.serviceWorker?.controller?.postMessage("CLEAR_PRIVATE_CACHE");
      if ("caches" in window) {
        const keys = await caches.keys();
        await Promise.all(
          keys.filter((key) => key.startsWith("life-os-private-")).map((key) => caches.delete(key)),
        );
      }
      indexedDB.deleteDatabase("life-os-offline");
      localStorage.removeItem("life-os:toolbox-token");
      await signOut({ redirectTo: "/sign-in" });
    });
  }

  return (
    <Button
      type="button"
      variant="ghost"
      className="w-full justify-start text-muted-foreground"
      onClick={handleSignOut}
      disabled={pending}
    >
      <LogOut /> 로그아웃
    </Button>
  );
}
