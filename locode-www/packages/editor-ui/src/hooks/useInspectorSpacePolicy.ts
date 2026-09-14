import { useCallback, useEffect, useState, type RefObject } from 'react';

export function shouldYieldAuxiliarySpace(options: {
  minCanvasWidth?: number | undefined;
  containerWidth: number;
  sidebarWidth: number;
  inspectorWidth: number;
  auxiliaryWidth: number;
  inspectorVisible: boolean;
  auxiliaryVisible: boolean;
  floating: boolean;
  manualOverride: boolean;
}) {
  return Boolean(
    options.minCanvasWidth &&
    options.containerWidth > 0 &&
    options.inspectorVisible &&
    options.auxiliaryVisible &&
    !options.floating &&
    !options.manualOverride &&
    options.containerWidth -
      options.sidebarWidth -
      options.inspectorWidth -
      options.auxiliaryWidth <
      options.minCanvasWidth,
  );
}
/** An ephemeral presentation override; never modifies persisted panel preferences. */
export function useInspectorSpacePolicy({
  fileId,
  container,
  sidebarWidth,
  inspectorWidth,
  auxiliaryWidth,
  inspectorVisible,
  auxiliaryVisible,
  floating,
}: {
  fileId?: string | undefined;
  container: RefObject<HTMLDivElement | null>;
  sidebarWidth: number;
  inspectorWidth: number;
  auxiliaryWidth: number;
  inspectorVisible: boolean;
  auxiliaryVisible: boolean;
  floating: boolean;
}) {
  const [request, setRequest] = useState<{
    fileId: string | undefined;
    minCanvasWidth: number;
    manual: boolean;
  }>();
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const element = container.current;
    if (!element) return;
    const measure = () => setWidth(element.getBoundingClientRect().width);
    measure();
    const observer =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : undefined;
    observer?.observe(element);
    window.addEventListener('resize', measure);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [container]);
  useEffect(() => {
    if (!inspectorVisible) setRequest(undefined);
  }, [inspectorVisible]);
  useEffect(() => {
    setRequest((previous) => (previous?.fileId !== fileId ? undefined : previous));
  }, [fileId]);
  const requestSpace = useCallback(
    (minCanvasWidth?: number) => {
      if (!minCanvasWidth || !Number.isFinite(minCanvasWidth) || minCanvasWidth < 0) {
        setRequest(undefined);
        return;
      }
      setRequest((previous) => ({
        fileId,
        minCanvasWidth,
        manual: previous && previous.fileId === fileId ? previous.manual : false,
      }));
    },
    [fileId],
  );
  const restore = useCallback(
    () => setRequest((previous) => (previous ? { ...previous, manual: true } : previous)),
    [],
  );
  const hidden = shouldYieldAuxiliarySpace({
    minCanvasWidth: request?.fileId === fileId ? request?.minCanvasWidth : undefined,
    containerWidth: width,
    sidebarWidth,
    inspectorWidth,
    auxiliaryWidth,
    inspectorVisible,
    auxiliaryVisible,
    floating,
    manualOverride: request?.manual ?? false,
  });
  return { hidden, requestSpace, restore };
}
