"use client";

import { useEffect, useEffectEvent, useRef } from "react";

import {
  createFlowSimulation,
  flowParticleCount,
  gatherProgress,
  type FlowGeometry,
  type FlowPointer,
  type FlowSimulation,
} from "./flow-field-simulation";
import { useFrameLoop, useInViewport, useLandingMotion, usePageVisible } from "./landing-motion";
import styles from "./landing.module.css";
import { ORBIT_VIEWBOX } from "./orbit-geometry";

interface FlowScene {
  context: CanvasRenderingContext2D;
  simulation: FlowSimulation;
  pointer: FlowPointer;
  /** Strength the pointer eases toward: 1 while hovering, 0 after leaving. */
  pointerTarget: number;
}

/** Caps the backing store near 1440×1000 at 1.25x so full-hero trails stay cheap per frame. */
const MAX_CANVAS_PIXELS = 2_400_000;
const COARSE_POINTER_QUERY = "(pointer: coarse)";
/** A press that travels further than this is a scroll or drag, not a tap. */
const TAP_SLOP = 10;

export function FlowField() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sceneRef = useRef<FlowScene | null>(null);
  const paintedReducedMotion = useRef<boolean | null>(null);
  const { paused, reducedMotion } = useLandingMotion();
  const inViewport = useInViewport(canvasRef);
  const pageVisible = usePageVisible();
  const running = !paused && !reducedMotion && inViewport && pageVisible;

  useFrameLoop(running, (elapsed, delta) => {
    const scene = sceneRef.current;
    if (!scene) return;
    scene.pointer.strength += (scene.pointerTarget - scene.pointer.strength) * Math.min(1, delta * 0.005);
    scene.simulation.step(delta, elapsed, { gather: gatherProgress(elapsed), pointer: scene.pointer });
    scene.simulation.draw(scene.context);
  });

  const isRunning = useEffectEvent(() => running);
  // Resizing clears the canvas, so repaint whatever the current mode shows.
  const repaint = useEffectEvent(() => {
    const scene = sceneRef.current;
    if (!scene) return;
    if (reducedMotion) scene.simulation.drawStill(scene.context);
    else scene.simulation.draw(scene.context);
  });

  useEffect(() => {
    const canvas = canvasRef.current;
    const host = canvas?.parentElement;
    const context = canvas?.getContext("2d");
    if (!canvas || !host || !context) return;
    const coarsePointer = typeof window.matchMedia === "function" && window.matchMedia(COARSE_POINTER_QUERY).matches;
    const simulation = createFlowSimulation({
      count: flowParticleCount(canvas.clientWidth, canvas.clientHeight, coarsePointer),
      trailLength: coarsePointer ? 10 : 16,
    });
    const scene: FlowScene = { context, simulation, pointer: { x: 0, y: 0, strength: 0 }, pointerTarget: 0 };
    sceneRef.current = scene;
    // Phones get a lighter backing store; the soft trails do not need full device resolution.
    const maxRatio = coarsePointer ? 1.5 : 2;
    let measured = "";
    let press: { x: number; y: number } | null = null;
    let disposed = false;

    const measure = () => {
      const width = canvas.clientWidth;
      const height = canvas.clientHeight;
      if (width === 0 || height === 0) return;
      const geometry = measureGeometry(canvas, host, width, height);
      const ratio = Math.min(window.devicePixelRatio || 1, maxRatio, Math.sqrt(MAX_CANVAS_PIXELS / (width * height)));
      // The observer's first callback and fonts.ready usually repeat the mount measurement.
      const key = `${width}x${height}@${ratio}:${geometry.centerX},${geometry.centerY},${geometry.scale}`;
      if (key === measured) return;
      measured = key;
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      simulation.resize(geometry);
      repaint();
    };
    const localPoint = (event: PointerEvent) => {
      const bounds = canvas.getBoundingClientRect();
      return { x: event.clientX - bounds.left, y: event.clientY - bounds.top };
    };
    const handlePointerMove = (event: PointerEvent) => {
      if (event.pointerType !== "mouse") return;
      const point = localPoint(event);
      scene.pointer.x = point.x;
      scene.pointer.y = point.y;
      scene.pointerTarget = 1;
    };
    const handlePointerLeave = () => {
      scene.pointerTarget = 0;
      // A mouse released outside the hero never reports its pointerup here.
      press = null;
    };
    const handlePointerDown = (event: PointerEvent) => {
      const onControl = event.target instanceof Element && event.target.closest("a, button, [data-spotlight]");
      // Secondary buttons and extra fingers are not taps.
      const secondary = event.isPrimary === false || event.button > 0;
      press = onControl || secondary ? null : { x: event.clientX, y: event.clientY };
    };
    // Only a tap on the background sends a ripple, so scrolling over the hero never does.
    const handlePointerUp = (event: PointerEvent) => {
      const tapped = press && Math.hypot(event.clientX - press.x, event.clientY - press.y) <= TAP_SLOP;
      press = null;
      // While paused a ripple would pile into velocity and burst out on resume.
      if (!tapped || !isRunning()) return;
      const point = localPoint(event);
      simulation.pulse(point.x, point.y);
    };
    const handlePointerCancel = () => {
      press = null;
    };

    measure();
    const resizeObserver = new ResizeObserver(measure);
    resizeObserver.observe(host);
    void document.fonts?.ready.then(() => {
      if (!disposed) measure();
    });
    host.addEventListener("pointermove", handlePointerMove, { passive: true });
    host.addEventListener("pointerleave", handlePointerLeave);
    host.addEventListener("pointerdown", handlePointerDown, { passive: true });
    host.addEventListener("pointerup", handlePointerUp, { passive: true });
    host.addEventListener("pointercancel", handlePointerCancel);

    return () => {
      disposed = true;
      resizeObserver.disconnect();
      host.removeEventListener("pointermove", handlePointerMove);
      host.removeEventListener("pointerleave", handlePointerLeave);
      host.removeEventListener("pointerdown", handlePointerDown);
      host.removeEventListener("pointerup", handlePointerUp);
      host.removeEventListener("pointercancel", handlePointerCancel);
      sceneRef.current = null;
    };
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.dataset.flowState = running ? "running" : reducedMotion ? "still" : paused ? "paused" : "idle";
    // Mount and resizes paint through measure(); only a preference change needs a repaint here.
    const previous = paintedReducedMotion.current;
    paintedReducedMotion.current = reducedMotion;
    if (previous !== null && previous !== reducedMotion) repaint();
  }, [paused, reducedMotion, running]);

  return <canvas ref={canvasRef} className={styles.flowField} aria-hidden="true" />;
}

function measureGeometry(canvas: HTMLCanvasElement, host: HTMLElement, width: number, height: number): FlowGeometry {
  const anchor = host.querySelector<HTMLElement>("[data-flow-anchor]");
  if (!anchor || anchor.offsetWidth === 0) {
    return { width, height, centerX: width / 2, centerY: height / 2, scale: 0 };
  }
  // Layout offsets ignore entrance transforms, so the flow targets where the orbit settles.
  let left = 0;
  let top = 0;
  for (
    let node: HTMLElement | null = anchor;
    node && node !== canvas.offsetParent;
    node = node.offsetParent instanceof HTMLElement ? node.offsetParent : null
  ) {
    left += node.offsetLeft;
    top += node.offsetTop;
  }
  const scale = anchor.offsetWidth / ORBIT_VIEWBOX.width;
  return {
    width,
    height,
    centerX: left + ORBIT_VIEWBOX.centerX * scale,
    centerY: top + ORBIT_VIEWBOX.centerY * scale,
    scale,
  };
}
