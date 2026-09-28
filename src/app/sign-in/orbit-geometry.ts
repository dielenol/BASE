export interface OrbitRing {
  rx: number;
  ry: number;
  /** Degrees, matching the SVG `rotate()` applied to the drawn ring. */
  tilt: number;
  /** Milliseconds per revolution for the domain nodes. */
  period: number;
  /** 1 travels clockwise on screen, -1 counter-clockwise. */
  direction: 1 | -1;
}

export interface OrbitPoint {
  x: number;
  y: number;
  /** -1 at the far side of the ring, 1 at the side facing the viewer. */
  depth: number;
}

/** Stage coordinates share the orbit SVG viewBox so rings, nodes and particles line up. */
export const ORBIT_VIEWBOX = { width: 660, height: 340, centerX: 330, centerY: 174 } as const;

export const ORBIT_RINGS = [
  { rx: 268, ry: 112, tilt: -18, period: 64_000, direction: 1 },
  { rx: 212, ry: 95, tilt: 24, period: 52_000, direction: -1 },
  { rx: 150, ry: 142, tilt: 0, period: 40_000, direction: 1 },
] as const satisfies readonly OrbitRing[];

export function orbitAngle(ring: OrbitRing, phase: number, elapsed: number) {
  return phase + ring.direction * (elapsed / ring.period) * Math.PI * 2;
}

export function orbitPoint(ring: OrbitRing, angle: number): OrbitPoint {
  const tilt = (ring.tilt * Math.PI) / 180;
  const localX = ring.rx * Math.cos(angle);
  const localY = ring.ry * Math.sin(angle);
  return {
    x: ORBIT_VIEWBOX.centerX + localX * Math.cos(tilt) - localY * Math.sin(tilt),
    y: ORBIT_VIEWBOX.centerY + localX * Math.sin(tilt) + localY * Math.cos(tilt),
    depth: Math.sin(angle),
  };
}
