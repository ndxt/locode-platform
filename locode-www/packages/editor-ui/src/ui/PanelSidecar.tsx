import React, { createContext, useContext, useState } from 'react';
import { createPortal } from 'react-dom';

interface PanelSidecarContextValue {
  host: HTMLDivElement | null;
}

const PanelSidecarContext = createContext<PanelSidecarContextValue | null>(null);

export function PanelSidecarProvider({ children }: { children: React.ReactNode }) {
  const [host, setHost] = useState<HTMLDivElement | null>(null);

  return (
    <PanelSidecarContext.Provider value={{ host }}>
      {children}
      <div
        ref={setHost}
        className="pointer-events-none absolute left-full inset-y-0 z-[110]"
        data-testid="panel-sidecar-host"
      />
    </PanelSidecarContext.Provider>
  );
}

export interface PanelSidecarPortalProps {
  children: React.ReactNode;
  className?: string | undefined;
  testId?: string | undefined;
  width: string;
  maxWidth?: string | undefined;
}

export function PanelSidecarPortal({
  children,
  className,
  testId,
  width,
  maxWidth,
}: PanelSidecarPortalProps) {
  const context = useContext(PanelSidecarContext);
  const host = context?.host;

  if (!host) {
    return null;
  }

  return createPortal(
    <div
      {...(testId ? { 'data-testid': testId } : {})}
      className={`pointer-events-auto h-full bg-bg-panel border-l border-r border-border-ide/60 dark:border-white/10 shadow-[8px_0_24px_rgba(0,0,0,0.15)] dark:shadow-[-8px_0_32px_rgba(0,0,0,0.6)] flex flex-col animate-in slide-in-from-left-4 duration-200 ${className ?? ''}`}
      style={{
        width,
        ...(maxWidth ? { maxWidth } : {}),
      }}
    >
      {children}
    </div>,
    host,
  );
}
