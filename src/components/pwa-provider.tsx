"use client";

import { useEffect } from "react";

export function PwaProvider() {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    let active = true;

    // Re-register whatever push subscription this browser currently holds. Browsers rotate
    // endpoints on their own, and the server has no way to learn the new one: it keeps
    // sending to the dead endpoint, gets a 410, drops the subscription and cancels every
    // scheduled job. Doing this on any page means the next app visit repairs it.
    void navigator.serviceWorker
      .register("/sw.js")
      .then((registration) => registration.pushManager.getSubscription())
      .then(async (subscription) => {
        if (!active || !subscription) return;
        await fetch("/api/v1/push/subscriptions", {
          method: "PUT",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(subscription),
        });
      })
      .catch(() => undefined);

    return () => {
      active = false;
    };
  }, []);
  return null;
}
