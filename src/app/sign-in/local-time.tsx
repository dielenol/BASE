"use client";

import { useSyncExternalStore } from "react";

const DEFAULT_GREETING = "반가워요, 다시 여기서.";
const MINUTE_MS = 60_000;
/** Wake just past each minute boundary so the clock never flips late. */
const MINUTE_SETTLE_MS = 20;

/** Time-of-day greeting; the server and first paint keep a neutral line to avoid hydration drift. */
export function TimeGreeting() {
  const minute = useLocalMinute();
  return minute === null ? DEFAULT_GREETING : greetingFor(new Date(minute * MINUTE_MS).getHours());
}

export function LocalClock({ className }: { className?: string }) {
  const minute = useLocalMinute();
  if (minute === null) return <span className={className}>--:--</span>;
  const now = new Date(minute * MINUTE_MS);
  return (
    <time className={className} dateTime={now.toISOString()}>
      {`${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`}
    </time>
  );
}

export function greetingFor(hour: number) {
  if (hour >= 5 && hour < 11) return "좋은 아침이에요. 다시 만나 반가워요.";
  if (hour >= 11 && hour < 17) return "좋은 오후예요. 다시 만나 반가워요.";
  if (hour >= 17 && hour < 22) return "편안한 저녁이에요. 다시 만나 반가워요.";
  return "고요한 밤이에요. 다시 만나 반가워요.";
}

function useLocalMinute() {
  return useSyncExternalStore(subscribeToClock, getLocalMinute, getServerMinute);
}

function subscribeToClock(onChange: () => void) {
  let timer = 0;
  const schedule = () => {
    window.clearTimeout(timer);
    timer = window.setTimeout(tick, MINUTE_MS - (Date.now() % MINUTE_MS) + MINUTE_SETTLE_MS);
  };
  const tick = () => {
    schedule();
    onChange();
  };
  // Background tabs throttle timers, so catch up as soon as the page is visible again.
  const handleVisibility = () => {
    if (document.visibilityState === "visible") tick();
  };
  schedule();
  document.addEventListener("visibilitychange", handleVisibility);
  return () => {
    window.clearTimeout(timer);
    document.removeEventListener("visibilitychange", handleVisibility);
  };
}

function getLocalMinute() {
  return Math.floor(Date.now() / MINUTE_MS);
}

function getServerMinute() {
  return null;
}
