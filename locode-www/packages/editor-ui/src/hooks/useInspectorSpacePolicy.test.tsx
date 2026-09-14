import { act, renderHook } from '@testing-library/react';
import { expect, it } from 'vitest';
import { shouldYieldAuxiliarySpace, useInspectorSpacePolicy } from './useInspectorSpacePolicy';
const base = {
  minCanvasWidth: 600,
  containerWidth: 1200,
  sidebarWidth: 250,
  inspectorWidth: 300,
  auxiliaryWidth: 320,
  inspectorVisible: true,
  auxiliaryVisible: true,
  floating: false,
  manualOverride: false,
};
it('only yields docked auxiliary space for an explicit width hint', () => {
  expect(shouldYieldAuxiliarySpace(base)).toBe(true);
  expect(shouldYieldAuxiliarySpace({ ...base, containerWidth: 1920 })).toBe(false);
  expect(shouldYieldAuxiliarySpace({ ...base, minCanvasWidth: undefined })).toBe(false);
  expect(shouldYieldAuxiliarySpace({ ...base, floating: true })).toBe(false);
  expect(shouldYieldAuxiliarySpace({ ...base, manualOverride: true })).toBe(false);
  expect(shouldYieldAuxiliarySpace({ ...base, inspectorVisible: false })).toBe(false);
});
it('respects manual restoration and clears requests on file/Inspector lifecycle', () => {
  const element = document.createElement('div');
  element.getBoundingClientRect = () => ({ width: 1200 }) as DOMRect;
  const container = { current: element };
  const { result, rerender } = renderHook(
    ({ fileId, inspectorVisible }) =>
      useInspectorSpacePolicy({ ...base, fileId, inspectorVisible, container }),
    { initialProps: { fileId: 'ontology', inspectorVisible: true } },
  );
  act(() => result.current.requestSpace(600));
  expect(result.current.hidden).toBe(true);
  act(() => result.current.restore());
  expect(result.current.hidden).toBe(false);
  act(() => result.current.requestSpace(600));
  expect(result.current.hidden).toBe(false);
  rerender({ fileId: 'api', inspectorVisible: true });
  expect(result.current.hidden).toBe(false);
  rerender({ fileId: 'ontology', inspectorVisible: true });
  act(() => result.current.requestSpace(600));
  expect(result.current.hidden).toBe(true);
  rerender({ fileId: 'ontology', inspectorVisible: false });
  expect(result.current.hidden).toBe(false);
});
