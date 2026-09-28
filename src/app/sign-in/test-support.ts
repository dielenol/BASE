import { act } from "@testing-library/react";
import { vi } from "vitest";

/** Replaces requestAnimationFrame with a manual queue; `flush` advances the clock one frame at a time. */
export function installFrames() {
  const pending = new Map<number, FrameRequestCallback>();
  let handle = 0;
  let now = 0;
  const request = vi.fn((callback: FrameRequestCallback) => {
    handle += 1;
    pending.set(handle, callback);
    return handle;
  });
  const cancel = vi.fn((id: number) => {
    pending.delete(id);
  });
  vi.stubGlobal("requestAnimationFrame", request);
  vi.stubGlobal("cancelAnimationFrame", cancel);
  return {
    request,
    cancel,
    pending: () => pending.size,
    flush(step = 16, count = 1) {
      for (let frame = 0; frame < count; frame += 1) {
        now += step;
        const callbacks = [...pending.values()];
        pending.clear();
        act(() => callbacks.forEach((callback) => callback(now)));
      }
    },
  };
}

/** The slice of CanvasRenderingContext2D the flow field touches, with spies on every call. */
export function fakeContext() {
  return {
    setTransform: vi.fn(),
    clearRect: vi.fn(),
    beginPath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    stroke: vi.fn(),
    arc: vi.fn(),
    fill: vi.fn(),
    globalCompositeOperation: "source-over",
    lineCap: "butt",
    lineWidth: 1,
    strokeStyle: "",
    fillStyle: "",
    shadowBlur: 0,
    shadowColor: "",
  };
}

export function asContext(context: ReturnType<typeof fakeContext>) {
  return context as unknown as CanvasRenderingContext2D;
}
