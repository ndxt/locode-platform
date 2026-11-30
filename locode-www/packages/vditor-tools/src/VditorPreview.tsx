import { useEffect, useRef } from 'react';
import Vditor from 'vditor';
import type { VditorPreviewProps } from './types';
import { useVditorTheme } from './useVditorTheme';
import { getVditorContentTheme } from './vditor-theme';
import { getVditorAssetBase } from './vditor-assets';

function scrollToAnchor(element: HTMLDivElement | null, fragment: string | undefined) {
  if (!element || !fragment?.startsWith('#')) return;
  try {
    const anchor = decodeURIComponent(fragment.slice(1));
    Array.from(element.querySelectorAll('[id]'))
      .find((heading) => heading.id === anchor)
      ?.scrollIntoView({ block: 'start' });
  } catch {
    // A malformed fragment cannot identify a heading.
  }
}

export function VditorPreview({
  value,
  linkBase,
  activeAnchor,
  className = '',
  style,
  theme,
  onLinkClick,
  onRenderError,
}: VditorPreviewProps) {
  const elementRef = useRef<HTMLDivElement>(null);
  const renderVersionRef = useRef(0);
  const activeAnchorRef = useRef(activeAnchor);
  const resolvedTheme = useVditorTheme(theme);

  useEffect(() => {
    const element = elementRef.current;
    if (!element) return undefined;
    const version = ++renderVersionRef.current;
    element.replaceChildren();
    void Vditor.preview(element, value || '', {
      cdn: getVditorAssetBase(),
      mode: resolvedTheme === 'dark' ? 'dark' : 'light',
      theme: { current: getVditorContentTheme(resolvedTheme) },
      hljs: { style: resolvedTheme === 'dark' ? 'native' : 'github' },
      markdown: { sanitize: true, ...(linkBase ? { linkBase } : {}) },
      after: () => {
        if (version === renderVersionRef.current) scrollToAnchor(element, activeAnchorRef.current);
      },
    }).catch((error: unknown) => {
      if (version !== renderVersionRef.current) return;
      element.textContent = value || '';
      onRenderError?.(error);
    });
    return () => {
      renderVersionRef.current += 1;
    };
  }, [linkBase, onRenderError, resolvedTheme, value]);

  useEffect(() => {
    activeAnchorRef.current = activeAnchor;
    scrollToAnchor(elementRef.current, activeAnchor);
  }, [activeAnchor]);

  useEffect(() => {
    const element = elementRef.current;
    if (!element || !onLinkClick) return undefined;
    const handleClick = (event: MouseEvent) => {
      const target = event.target instanceof Element ? event.target.closest('a[href]') : null;
      const href = target?.getAttribute('href');
      if (href) onLinkClick(href, event);
    };
    element.addEventListener('click', handleClick);
    return () => element.removeEventListener('click', handleClick);
  }, [onLinkClick]);

  return (
    <div
      ref={elementRef}
      data-vditor-theme={theme}
      className={`vditor-reset vditor-tools-preview ${className}`.trim()}
      style={style}
    />
  );
}
