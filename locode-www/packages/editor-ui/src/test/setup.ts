import * as jestDomMatchers from '@testing-library/jest-dom/matchers';
import { expect } from 'vitest';

expect.extend(jestDomMatchers);

class MockResizeObserver {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}

if (typeof globalThis.ResizeObserver === 'undefined') {
  globalThis.ResizeObserver = MockResizeObserver as typeof ResizeObserver;
}

if (typeof globalThis.matchMedia === 'undefined') {
  Object.defineProperty(globalThis, 'matchMedia', {
    configurable: true,
    value: (query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    }),
  });
}

const originalGetComputedStyle = globalThis.getComputedStyle?.bind(globalThis);
if (originalGetComputedStyle) {
  Object.defineProperty(globalThis, 'getComputedStyle', {
    configurable: true,
    value: (element: Element) => originalGetComputedStyle(element),
  });
}

// jsdom 未实现 DOMMatrixReadOnly；React Flow 更新节点内部状态时用它解析 viewport transform
class MockDOMMatrixReadOnly {
  m11 = 1;
  m22 = 1;
  m41 = 0;
  m42 = 0;
  constructor(init?: string | number[]) {
    if (typeof init === 'string' && init.startsWith('matrix(')) {
      const values = init
        .slice(7, -1)
        .split(',')
        .map((item) => Number(item.trim()));
      if (values.length >= 6 && values.every((item) => Number.isFinite(item))) {
        this.m11 = values[0] ?? 1;
        this.m22 = values[3] ?? 1;
        this.m41 = values[4] ?? 0;
        this.m42 = values[5] ?? 0;
      }
    }
  }
}

if (typeof globalThis.DOMMatrixReadOnly === 'undefined') {
  Object.defineProperty(globalThis, 'DOMMatrixReadOnly', {
    configurable: true,
    writable: true,
    value: MockDOMMatrixReadOnly,
  });
}
