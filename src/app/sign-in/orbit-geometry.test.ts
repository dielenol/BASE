import { describe, expect, it } from "vitest";

import { ORBIT_RINGS, ORBIT_VIEWBOX, orbitAngle, orbitPoint } from "./orbit-geometry";

describe("orbit geometry", () => {
  it("places angle zero on the tilted major axis, matching the SVG rotate transform", () => {
    for (const ring of ORBIT_RINGS) {
      const tilt = (ring.tilt * Math.PI) / 180;
      const point = orbitPoint(ring, 0);
      expect(point.x).toBeCloseTo(ORBIT_VIEWBOX.centerX + ring.rx * Math.cos(tilt));
      expect(point.y).toBeCloseTo(ORBIT_VIEWBOX.centerY + ring.rx * Math.sin(tilt));
      expect(point.depth).toBeCloseTo(0);
    }
  });

  it("brings the lower half of each ring toward the viewer", () => {
    for (const ring of ORBIT_RINGS) {
      const near = orbitPoint(ring, Math.PI / 2);
      const far = orbitPoint(ring, -Math.PI / 2);
      expect(near.depth).toBe(1);
      expect(far.depth).toBe(-1);
      expect(near.y).toBeGreaterThan(far.y);
    }
  });

  it("advances one revolution per period in each ring's direction", () => {
    const [clockwise, counterClockwise] = ORBIT_RINGS;
    expect(orbitAngle(clockwise, 0.5, clockwise.period)).toBeCloseTo(0.5 + Math.PI * 2);
    expect(orbitAngle(counterClockwise, 0.5, counterClockwise.period / 4)).toBeCloseTo(0.5 - Math.PI / 2);
  });
});
