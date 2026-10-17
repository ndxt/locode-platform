import { useLayoutEffect, useMemo, useRef, useSyncExternalStore, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import './styles/design-panel.css';

export const DATABASE_DESIGN_TAB_ID = 'database-design';

/** A plugin instance owns the presentation slots; the canvas owns every editor and request. */
export class DatabaseDesignPanels {
  private targets = new Map<string, HTMLElement>();
  private listeners = new Set<() => void>();

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  get(fileId: string) {
    return this.targets.get(fileId);
  }

  commitActiveInput(fileId: string) {
    const target = this.targets.get(fileId);
    const input = target?.ownerDocument.activeElement;
    if (input instanceof HTMLElement && target?.contains(input)) input.blur();
  }

  register(fileId: string, target: HTMLElement) {
    this.targets.set(fileId, target);
    this.listeners.forEach((listener) => listener());
    return () => {
      if (this.targets.get(fileId) !== target) return;
      this.targets.delete(fileId);
      target.remove();
      this.listeners.forEach((listener) => listener());
    };
  }
}

/** Detaching the slot hides the DOM without unmounting edits, pending writes, or leave guards. */
export function DatabaseDesignPanel({
  panels,
  fileId,
}: {
  panels: DatabaseDesignPanels;
  fileId: string;
}) {
  const target = useSyncExternalStore(
    panels.subscribe,
    () => panels.get(fileId),
    () => undefined,
  );
  const slot = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const container = slot.current;
    if (!container || !target) return;
    container.appendChild(target);
    return () => {
      if (target.parentElement === container) target.remove();
    };
  }, [target]);
  return <div className="er-design-panel" ref={slot} data-testid="database-design-panel" />;
}

export function DatabaseDesignPortal({
  panels,
  fileId,
  children,
}: {
  panels: DatabaseDesignPanels;
  fileId: string;
  children: ReactNode;
}) {
  const target = useMemo(() => {
    const element = window.document.createElement('div');
    element.className = 'er-design-panel__content';
    return element;
  }, [panels, fileId]);
  useLayoutEffect(() => panels.register(fileId, target), [panels, fileId, target]);
  return createPortal(children, target);
}
