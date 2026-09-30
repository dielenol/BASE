"use client";

import { Bell, BellOff, Loader2 } from "lucide-react";
import { useEffect, useState, useSyncExternalStore, useTransition } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { getClientRequestMessage, requestJson } from "@/lib/client-request";

export function PushSettings({ onSubscriptionChange }: { onSubscriptionChange?: () => void } = {}) {
  const supported = useSyncExternalStore<boolean | null>(
    () => () => undefined,
    () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window,
    // Unknown on the server: render the row's final shape so the sections below do not move after hydration.
    () => null,
  );
  const [subscribed, setSubscribed] = useState(false);
  const [pending, startTransition] = useTransition();
  useEffect(() => {
    let active = true;
    // `PwaProvider` re-registers a rotated subscription on every page, so this only has to
    // report what the browser currently holds.
    navigator.serviceWorker?.ready
      .then((registration) => registration.pushManager.getSubscription())
      .then((value) => {
        if (active) setSubscribed(Boolean(value));
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  function enable() {
    startTransition(async () => {
      try {
        const permission = await Notification.requestPermission();
        if (permission !== "granted") {
          toast.error("브라우저 알림 권한이 필요합니다.");
          return;
        }
        const key = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
        if (!key) {
          toast.error("VAPID public key가 설정되지 않았습니다.");
          return;
        }
        const registration = await navigator.serviceWorker.ready;
        const subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: base64UrlToUint8Array(key) });
        await requestJson("/api/v1/push/subscriptions", {
          method: "PUT",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(subscription),
        }, "알림 구독을 저장하지 못했습니다.");
        setSubscribed(true);
        onSubscriptionChange?.();
        toast.success("Today 요약과 시간 블록 알림을 켰습니다.");
      } catch (error) {
        toast.error(getClientRequestMessage(error, "알림을 켜지 못했습니다."));
      }
    });
  }

  function disable() {
    startTransition(async () => {
      try {
        const registration = await navigator.serviceWorker.ready;
        const subscription = await registration.pushManager.getSubscription();
        if (subscription) {
          await requestJson("/api/v1/push/subscriptions", {
            method: "DELETE",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ endpoint: subscription.endpoint }),
          }, "알림 구독을 해제하지 못했습니다.");
          await subscription.unsubscribe();
        }
        setSubscribed(false);
        onSubscriptionChange?.();
        toast.success("Life OS 알림을 껐습니다.");
      } catch (error) {
        toast.error(getClientRequestMessage(error, "알림을 끄지 못했습니다."));
      }
    });
  }

  if (supported === false) return <p className="text-sm text-muted-foreground">이 브라우저는 Web Push를 지원하지 않습니다.</p>;
  return <div className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-sm font-medium">{supported === null ? "이 브라우저의 알림 확인 중" : subscribed ? "이 브라우저에서 알림 사용 중" : "이 브라우저의 알림 꺼짐"}</p><p className="mt-1 text-xs text-muted-foreground">가족 일정 알림은 Google Calendar 설정을 따릅니다.</p></div><Button variant={subscribed ? "outline" : "default"} onClick={subscribed ? disable : enable} disabled={pending || supported === null}>{pending ? <Loader2 className="animate-spin" /> : subscribed ? <BellOff /> : <Bell />}{subscribed ? "이 브라우저 끄기" : "이 브라우저 켜기"}</Button></div>;
}

function base64UrlToUint8Array(value: string) {
  const padding = "=".repeat((4 - (value.length % 4)) % 4);
  const base64 = (value + padding).replace(/-/g, "+").replace(/_/g, "/");
  return Uint8Array.from(atob(base64), (character) => character.charCodeAt(0));
}
