"use client";

import {
  ArrowUpRight,
  BookOpenText,
  CalendarDays,
  Check,
  Dumbbell,
  GraduationCap,
  ListChecks,
  Wallet,
} from "lucide-react";
import { useEffect, useRef, type CSSProperties } from "react";

import { useFrameLoop, useInViewport, useLandingMotion, usePageVisible } from "./landing-motion";
import styles from "./landing.module.css";
import { ORBIT_RINGS, ORBIT_VIEWBOX, orbitAngle, orbitPoint, type OrbitRing } from "./orbit-geometry";

/** Evenly spaced per ring; the starting phases keep the first (and reduced-motion) frame clear of the cards. */
const ORBIT_NODES = [
  { label: "할 일", icon: ListChecks, ring: 0, phase: 1.32 },
  { label: "가계", icon: Wallet, ring: 0, phase: 3.41 },
  { label: "학습", icon: GraduationCap, ring: 0, phase: 5.51 },
  { label: "일정", icon: CalendarDays, ring: 1, phase: 0.02 },
  { label: "지식", icon: BookOpenText, ring: 1, phase: 2.11 },
  { label: "운동", icon: Dumbbell, ring: 1, phase: 4.21 },
] as const;
/** The Life OS mark as one continuous stroke, drawn from the open tail into the center. */
const SPIRAL_PATH =
  "M33.1 77.2Q24.4 74.2 24.4 64.6V34.3A12 12 0 0 1 36.4 22.2H63.8A12 12 0 0 1 75.8 34.2V61.6A11.7 11.7 0 0 1 64.1 73.3H51A11.6 11.6 0 0 1 39.4 61.7V44.1A5.1 5.1 0 0 1 44.5 39H56.2A4.5 4.5 0 0 1 60.7 43.5V56.3A3.6 3.6 0 0 1 57.1 59.9H54.7";
const SPIRAL_TIP_PATH = "M60.7 53.4V56.3A3.6 3.6 0 0 1 57.1 59.9H54.7";
const CALENDAR_BARS = [0.5, 0.75, 1, 0.75, 0.5, 1, 0.5] as const;

export function LifeOrbit() {
  const stageRef = useRef<HTMLDivElement>(null);
  const nodeRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const parallax = useRef({ x: 0, y: 0, targetX: 0, targetY: 0 });
  const { paused, reducedMotion } = useLandingMotion();
  const inViewport = useInViewport(stageRef);
  const pageVisible = usePageVisible();
  const running = !paused && !reducedMotion && inViewport && pageVisible;

  useFrameLoop(running, (elapsed, delta) => {
    ORBIT_NODES.forEach((node, index) => {
      const element = nodeRefs.current[index];
      if (!element) return;
      for (const [property, value] of Object.entries(nodeVariables(ORBIT_RINGS[node.ring], node.phase, elapsed))) {
        element.style.setProperty(property, value);
      }
    });
    const offset = parallax.current;
    const ease = Math.min(1, delta * 0.004);
    offset.x += (offset.targetX - offset.x) * ease;
    offset.y += (offset.targetY - offset.y) * ease;
    stageRef.current?.style.setProperty("--mx", offset.x.toFixed(3));
    stageRef.current?.style.setProperty("--my", offset.y.toFixed(3));
  });

  useEffect(() => {
    if (reducedMotion) return;
    const handlePointerMove = (event: PointerEvent) => {
      if (event.pointerType !== "mouse") return;
      parallax.current.targetX = (event.clientX / window.innerWidth - 0.5) * 2;
      parallax.current.targetY = (event.clientY / window.innerHeight - 0.5) * 2;
    };
    window.addEventListener("pointermove", handlePointerMove, { passive: true });
    return () => window.removeEventListener("pointermove", handlePointerMove);
  }, [reducedMotion]);

  return (
    <div className={styles.orbit} data-testid="life-orbit">
      <div ref={stageRef} className={styles.orbitStage} data-testid="orbit-stage" data-flow-anchor aria-hidden="true">
        <div className={styles.orbitGlow} />
        <svg className={styles.orbitLines} viewBox={`0 0 ${ORBIT_VIEWBOX.width} ${ORBIT_VIEWBOX.height}`} fill="none">
          {ORBIT_RINGS.map((ring, index) => index === 2 ? (
            // The dashed ring spins with a CSS transform, which would replace an SVG tilt attribute.
            <g key={index} transform={ringTilt(ring)}>
              <ellipse {...ringShape(ring)} className={styles.ringDashed} />
            </g>
          ) : (
            <ellipse
              key={index}
              {...ringShape(ring)}
              transform={ringTilt(ring)}
              className={styles.ring}
              style={{ "--ring": index } as CSSProperties}
              pathLength={1}
            />
          ))}
          <ellipse {...ringShape(ORBIT_RINGS[0])} transform={ringTilt(ORBIT_RINGS[0])} className={styles.orbitRunner} pathLength={100} />
          <ellipse {...ringShape(ORBIT_RINGS[1])} transform={ringTilt(ORBIT_RINGS[1])} className={styles.orbitRunnerSecondary} pathLength={100} />
          <path className={styles.orbitTicks} d="M 330 8 V 23 M 330 319 V 334 M 19 174 H 34 M 626 174 H 641" />
        </svg>

        <div className={styles.orbitCore}>
          <span className={styles.coreRipple} />
          <span className={styles.coreRipple} />
          <span className={styles.coreRing} />
          <svg className={styles.coreMark} viewBox="0 0 100 100" fill="none">
            <path className={styles.markTrack} d={SPIRAL_PATH} />
            <path className={styles.markLine} d={SPIRAL_PATH} pathLength={1} />
            <path className={styles.markTip} d={SPIRAL_TIP_PATH} pathLength={1} />
            <path className={styles.markFlow} d={SPIRAL_PATH} pathLength={1} />
          </svg>
          <span className={styles.coreTitle}>Life<span>OS</span></span>
          <span className={styles.coreCaption}>ALL IN YOUR ORBIT</span>
        </div>

        {ORBIT_NODES.map(({ label, icon: Icon, ring, phase }, index) => (
          <span
            key={label}
            ref={(element) => {
              nodeRefs.current[index] = element;
            }}
            className={styles.orbitNode}
            style={nodeVariables(ORBIT_RINGS[ring], phase, 0) as CSSProperties}
          >
            <span className={styles.orbitNodeBody} style={{ "--n": index } as CSSProperties}>
              <Icon />
              {label}
            </span>
          </span>
        ))}

        <div className={`${styles.floatingCard} ${styles.taskCard}`}>
          <div className={styles.cardEyebrow}><span className={styles.cardDot} /> MAKE IT HAPPEN <ArrowUpRight /></div>
          <p>하나씩, 가볍게.</p>
          <div className={styles.sampleTask}>
            <span className={styles.taskCheck}><Check /></span>
            <span className={styles.taskText}>오늘의 가장 중요한 일</span>
          </div>
          <div className={`${styles.sampleTask} ${styles.sampleTaskNext}`}>
            <span className={styles.taskCheck}><Check /></span>
            <span className={styles.taskText}>미뤄둔 아이디어 정리</span>
          </div>
          <div className={styles.taskProgress}><span /></div>
        </div>
        <div className={`${styles.floatingCard} ${styles.calendarCard}`}>
          <div className={styles.cardEyebrow}><CalendarDays /> ROOM FOR LIFE</div>
          <p>함께하는 저녁</p>
          <div className={styles.calendarTime}>18:30 <span>—</span> 20:00</div>
          <div className={styles.calendarBars}>
            {CALENDAR_BARS.map((height, index) => (
              <span key={index} style={{ "--h": height, "--b": index } as CSSProperties} />
            ))}
          </div>
        </div>
        <div className={styles.focusChip}>
          <svg className={styles.focusRing} viewBox="0 0 20 20">
            <circle cx="10" cy="10" r="8" />
            <circle className={styles.focusProgress} cx="10" cy="10" r="8" pathLength={1} />
          </svg>
          나에게 집중하는 시간 <span className={styles.focusTime}>25:00</span>
        </div>
        <span className={styles.sceneLabel}>LESS FRICTION. MORE FLOW.</span>
        <span className={styles.orbitStar}>+</span>
      </div>
      <p className={styles.orbitCaption}>
        <span className={styles.liveDot} aria-hidden="true" />
        할 일, 시간, 일상. 나를 중심으로 연결되다.
      </p>
    </div>
  );
}

function ringShape(ring: OrbitRing) {
  return { cx: ORBIT_VIEWBOX.centerX, cy: ORBIT_VIEWBOX.centerY, rx: ring.rx, ry: ring.ry };
}

function ringTilt(ring: OrbitRing) {
  return ring.tilt ? `rotate(${ring.tilt} ${ORBIT_VIEWBOX.centerX} ${ORBIT_VIEWBOX.centerY})` : undefined;
}

/** Stage-space position plus depth cues; the far half of each ring passes behind the core. */
function nodeVariables(ring: OrbitRing, phase: number, elapsed: number): Record<`--${string}`, string> {
  const point = orbitPoint(ring, orbitAngle(ring, phase, elapsed));
  const nearness = (point.depth + 1) / 2;
  return {
    "--ox": point.x.toFixed(2),
    "--oy": point.y.toFixed(2),
    "--os": (0.78 + nearness * 0.28).toFixed(3),
    "--oo": (0.38 + nearness * 0.62).toFixed(3),
    "--oz": point.depth > 0 ? "5" : "1",
  };
}
