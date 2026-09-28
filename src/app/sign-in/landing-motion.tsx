"use client";

import { Pause, Play } from "lucide-react";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type PointerEvent,
  type ReactNode,
  type RefObject,
} from "react";

import { Button } from "@/components/ui/button";

import styles from "./landing.module.css";

interface LandingMotionValue {
  paused: boolean;
  reducedMotion: boolean;
  togglePaused: () => void;
}

const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";
/** Longest frame the loops integrate, so a throttled tab resumes without a jump. */
const MAX_FRAME_DELTA = 50;

const LandingMotionContext = createContext<LandingMotionValue>({
  paused: false,
  reducedMotion: false,
  togglePaused: () => undefined,
});

/** Owns the page-wide pause switch so CSS loops, the flow canvas and the orbit stop together. */
export function LandingMotion({ className, children }: { className?: string; children: ReactNode }) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [paused, setPaused] = useState(false);
  const reducedMotion = useSyncExternalStore(subscribeToReducedMotion, getReducedMotion, getServerReducedMotion);
  const togglePaused = useCallback(() => setPaused((value) => !value), []);
  const value = useMemo(() => ({ paused, reducedMotion, togglePaused }), [paused, reducedMotion, togglePaused]);

  // Pausing mid-intro must not strand entrances half-drawn (a hidden CTA, a blurred headline):
  // settle the one-shot animations and let the stylesheet freeze only the loops.
  useEffect(() => {
    const root = rootRef.current;
    if (!paused || !root || typeof root.getAnimations !== "function") return;
    for (const animation of root.getAnimations({ subtree: true })) {
      const oneShot = animation.effect?.getTiming().iterations !== Infinity;
      // Scroll-linked reveals follow the scroll position; the stylesheet settles those instead.
      if (oneShot && animation.timeline === document.timeline) animation.finish();
    }
  }, [paused]);

  return (
    <LandingMotionContext.Provider value={value}>
      <div ref={rootRef} className={className} data-motion-paused={paused} onPointerMove={followSpotlight}>
        {children}
      </div>
    </LandingMotionContext.Provider>
  );
}

export function useLandingMotion() {
  return useContext(LandingMotionContext);
}

export function MotionToggle() {
  const { paused, togglePaused } = useLandingMotion();

  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      className={styles.motionToggle}
      aria-label={paused ? "모션 재생" : "모션 일시정지"}
      onClick={togglePaused}
    >
      {paused ? <Play aria-hidden="true" /> : <Pause aria-hidden="true" />}
    </Button>
  );
}

/** Calls `onFrame` every animation frame while `active`; elapsed time survives pauses. */
export function useFrameLoop(active: boolean, onFrame: (elapsed: number, delta: number) => void) {
  const elapsed = useRef(0);
  const frame = useEffectEvent(onFrame);

  useEffect(() => {
    if (!active) return;
    let handle = 0;
    let previous: number | undefined;
    const tick = (now: number) => {
      const delta = previous === undefined ? 16 : Math.min(Math.max(now - previous, 0), MAX_FRAME_DELTA);
      previous = now;
      elapsed.current += delta;
      frame(elapsed.current, delta);
      handle = requestAnimationFrame(tick);
    };
    handle = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(handle);
  }, [active]);
}

export function useInViewport(target: RefObject<Element | null>) {
  const [inViewport, setInViewport] = useState(true);

  useEffect(() => {
    const element = target.current;
    if (!element || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver((entries) => {
      const latest = entries[entries.length - 1];
      if (latest) setInViewport(latest.isIntersecting);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [target]);

  return inViewport;
}

export function usePageVisible() {
  return useSyncExternalStore(subscribeToVisibility, getPageVisible, getServerPageVisible);
}

function followSpotlight(event: PointerEvent<HTMLDivElement>) {
  if (event.pointerType !== "mouse" || !(event.target instanceof Element)) return;
  const surface = event.target.closest<HTMLElement>("[data-spotlight]");
  if (!surface) return;
  const bounds = surface.getBoundingClientRect();
  surface.style.setProperty("--spot-x", `${Math.round(event.clientX - bounds.left)}px`);
  surface.style.setProperty("--spot-y", `${Math.round(event.clientY - bounds.top)}px`);
}

function subscribeToReducedMotion(onChange: () => void) {
  if (typeof window.matchMedia !== "function") return () => undefined;
  const media = window.matchMedia(REDUCED_MOTION_QUERY);
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
}

function getReducedMotion() {
  return typeof window.matchMedia === "function" && window.matchMedia(REDUCED_MOTION_QUERY).matches;
}

// The stylesheet already disables animation before hydration; JS catches up on the client.
function getServerReducedMotion() {
  return false;
}

function subscribeToVisibility(onChange: () => void) {
  document.addEventListener("visibilitychange", onChange);
  return () => document.removeEventListener("visibilitychange", onChange);
}

function getPageVisible() {
  return document.visibilityState !== "hidden";
}

function getServerPageVisible() {
  return true;
}
