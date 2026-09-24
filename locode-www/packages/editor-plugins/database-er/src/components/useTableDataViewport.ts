import { useLayoutEffect, useRef, useState } from 'react';

/** Antd's body owns both scrollbars. Measure the real header, including wrapped bilingual titles. */
export function useTableDataViewport() {
  const ref = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState(200);
  useLayoutEffect(() => {
    const container = ref.current;
    if (!container) return;
    let header: Element | null = null;
    const measure = () => {
      const rect = container.getBoundingClientRect();
      // TableManager keeps inactive tabs mounted. Keep the last usable measurement while hidden.
      if (rect.height <= 0 || rect.width <= 0) return;
      const nextHeader = container.querySelector('.ant-table-header');
      if (nextHeader !== header) {
        if (header) observer?.unobserve(header);
        header = nextHeader;
        if (header) observer?.observe(header);
      }
      const next = Math.max(
        1,
        Math.floor(rect.height - (header?.getBoundingClientRect().height ?? 0) - 2),
      );
      setHeight((previous) => (previous === next ? previous : next));
    };
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    observer?.observe(container);
    const mutation = new MutationObserver(measure);
    mutation.observe(container, { childList: true, subtree: true });
    measure();
    window.addEventListener('resize', measure);
    return () => {
      observer?.disconnect();
      mutation.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, []);
  return { ref, height };
}
