import { describe, expect, it } from "vitest";

import {
  createFlowSimulation,
  createRandom,
  flowParticleCount,
  gatherProgress,
  type FlowGeometry,
  type FlowSimulation,
} from "./flow-field-simulation";
import { asContext, fakeContext } from "./test-support";

const geometry: FlowGeometry = { width: 1200, height: 800, centerX: 420, centerY: 560, scale: 1.1 };

function run(simulation: FlowSimulation, frames: number, gather?: number) {
  let elapsed = 0;
  for (let frame = 0; frame < frames; frame += 1) {
    elapsed += 16;
    simulation.step(16, elapsed, { gather: gather ?? gatherProgress(elapsed) });
  }
}

function settledSimulation() {
  const simulation = createFlowSimulation({ count: 400, trailLength: 12 });
  simulation.resize(geometry);
  run(simulation, 300);
  return simulation;
}

describe("flow field simulation", () => {
  it("repeats the same sequence for the same seed", () => {
    const first = createRandom(7);
    const second = createRandom(7);
    const values = [first(), first(), first()];
    expect(values).toEqual([second(), second(), second()]);
    for (const value of values) {
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(1);
    }
  });

  it("scales the particle budget with area and pointer precision", () => {
    expect(flowParticleCount(100, 100, false)).toBe(160);
    expect(flowParticleCount(4_000, 3_000, false)).toBe(700);
    expect(flowParticleCount(4_000, 3_000, true)).toBe(320);
    expect(flowParticleCount(1_440, 956, true)).toBeLessThan(flowParticleCount(1_440, 956, false));
  });

  it("holds the scatter briefly before easing fully into the orbit", () => {
    expect(gatherProgress(0)).toBe(0);
    expect(gatherProgress(400)).toBe(0);
    expect(gatherProgress(1_500)).toBeGreaterThan(0);
    expect(gatherProgress(1_500)).toBeLessThan(1);
    expect(gatherProgress(2_600)).toBe(1);
    expect(gatherProgress(10_000)).toBe(1);
  });

  it("gathers the scattered opening into the orbit bands", () => {
    const simulation = createFlowSimulation({ count: 400, trailLength: 12 });
    simulation.resize(geometry);
    const scattered = simulation.ringError();
    run(simulation, 300);
    expect(simulation.ringError()).toBeLessThan(scattered * 0.4);
  });

  it("keeps drifting freely while gathering is off", () => {
    const simulation = createFlowSimulation({ count: 400, trailLength: 12 });
    simulation.resize(geometry);
    const scattered = simulation.ringError();
    run(simulation, 300, 0);
    expect(simulation.ringError()).toBeGreaterThan(scattered * 0.6);
  });

  it("knocks nearby particles off their rings with a pulse", () => {
    const control = settledSimulation();
    const disturbed = settledSimulation();
    disturbed.pulse(geometry.centerX, geometry.centerY + 120);
    run(control, 20, 1);
    run(disturbed, 20, 1);
    expect(disturbed.ringError()).toBeGreaterThan(control.ringError());
  });

  it("keeps the ring fit when the canvas is resized proportionally", () => {
    const simulation = settledSimulation();
    const before = simulation.ringError();
    simulation.resize({ width: 600, height: 400, centerX: 210, centerY: 280, scale: 0.55 });
    expect(simulation.ringError()).toBeCloseTo(before, 5);
  });

  it("paints additive trails and restores the default compositing afterwards", () => {
    const simulation = settledSimulation();
    const context = fakeContext();
    simulation.draw(asContext(context));
    expect(context.clearRect).toHaveBeenCalledWith(0, 0, geometry.width, geometry.height);
    expect(context.stroke).toHaveBeenCalled();
    expect(context.lineTo).toHaveBeenCalled();
    expect(context.globalCompositeOperation).toBe("source-over");
    expect(context.shadowBlur).toBe(0);
  });

  it("renders a settled long exposure for reduced motion", () => {
    const simulation = createFlowSimulation({ count: 300, trailLength: 10 });
    simulation.resize(geometry);
    const context = fakeContext();
    simulation.drawStill(asContext(context));
    expect(context.clearRect).toHaveBeenCalledTimes(1);
    expect(context.stroke.mock.calls.length).toBeGreaterThan(90);
    expect(context.globalCompositeOperation).toBe("source-over");
    expect(simulation.ringError()).toBeLessThan(0.2);
  });

  it("repaints the identical still frame however often it is requested", () => {
    const simulation = createFlowSimulation({ count: 200, trailLength: 10 });
    simulation.resize(geometry);
    const first = fakeContext();
    const second = fakeContext();
    simulation.drawStill(asContext(first));
    run(simulation, 30);
    simulation.drawStill(asContext(second));
    expect(second.lineTo.mock.calls).toEqual(first.lineTo.mock.calls);
  });

  it("keeps glow strokes finite even for trails shorter than the glow", () => {
    const simulation = createFlowSimulation({ count: 200, trailLength: 4 });
    simulation.resize(geometry);
    run(simulation, 200);
    const context = fakeContext();
    simulation.draw(asContext(context));
    const points = [...context.moveTo.mock.calls, ...context.lineTo.mock.calls].flat();
    expect(points.length).toBeGreaterThan(0);
    expect(points.every(Number.isFinite)).toBe(true);
  });

  it("waits for a measured canvas before simulating or drawing", () => {
    const simulation = createFlowSimulation({ count: 200, trailLength: 8 });
    const context = fakeContext();
    simulation.step(16, 16, { gather: 1 });
    simulation.drawStill(asContext(context));
    expect(context.clearRect).not.toHaveBeenCalled();
    expect(simulation.ringError()).toBeNaN();
  });
});
