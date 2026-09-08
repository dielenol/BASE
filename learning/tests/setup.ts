import "@testing-library/jest-dom/vitest";

// JSDOM does not provide this browser API, but Life OS's shared Radix
// components measure themselves with it. The mock keeps component tests
// focused on behavior.
class ResizeObserverMock {
  observe() {}
  unobserve() {}
  disconnect() {}
}

Object.defineProperty(globalThis, "ResizeObserver", {
  configurable: true,
  value: ResizeObserverMock,
});

// Radix Select uses Pointer Events' capture methods while opening its list.
// JSDOM omits them, so provide the inert browser-shaped methods required for
// tests to exercise the visible combobox instead of its hidden form input.
if (typeof HTMLElement !== "undefined") {
  Object.defineProperties(HTMLElement.prototype, {
    hasPointerCapture: {
      configurable: true,
      value: () => false,
    },
    setPointerCapture: {
      configurable: true,
      value: () => {},
    },
    releasePointerCapture: {
      configurable: true,
      value: () => {},
    },
    scrollIntoView: {
      configurable: true,
      value: () => {},
    },
  });
}
