import { expect } from 'vitest';
import * as matchers from '@testing-library/jest-dom/matchers';

// Bind DOM assertions to this package's runner, even when peer dependencies resolve another Vitest.
expect.extend(matchers);

if (!globalThis.matchMedia) {
  Object.defineProperty(globalThis, 'matchMedia', {
    writable: true,
    value: (query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    }),
  });
}

if (!globalThis.ResizeObserver) {
  class ResizeObserverMock {
    observe() {}

    unobserve() {}

    disconnect() {}
  }

  Object.defineProperty(globalThis, 'ResizeObserver', {
    writable: true,
    value: ResizeObserverMock,
  });
}

const originalGetComputedStyle = globalThis.getComputedStyle?.bind(globalThis);
if (originalGetComputedStyle) {
  Object.defineProperty(globalThis, 'getComputedStyle', {
    writable: true,
    value: (element: Element) => originalGetComputedStyle(element),
  });
}
