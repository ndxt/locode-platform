// ---------------------------------------------------------------------------
// PagePreviewRenderer — live preview of a page with full runtime support
// ---------------------------------------------------------------------------

import React, { useCallback, useMemo, useState } from 'react';
import { Square } from 'lucide-react';
import type { PageSchema } from '@shenbi/schema';
import {
  antdResolver,
  compileSchema,
  Container,
  ShenbiPage,
  type RuntimeDebugEvent,
  usePageRuntime,
} from '@shenbi/engine';
import { useRuntimeLogStore } from '../store/runtimeLogStore';

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export interface PagePreviewRendererProps {
  schema: PageSchema;
  fileId: string;
  fileName?: string;
  gatewayLoader?: ((fileId: string) => Promise<Record<string, unknown>>) | undefined;
  onExit: () => void;
}

export function PagePreviewRenderer({
  schema,
  fileId,
  fileName,
  gatewayLoader,
  onExit,
}: PagePreviewRendererProps) {
  const [pageRoot, setPageRoot] = useState<HTMLElement | null>(null);
  const recordDebugEvent = useRuntimeLogStore((state) => state.recordDebugEvent);

  // Build resolver once — antdResolver({}) gives a no-op resolver that
  // still registers Container. Real antd components will only render if
  // antd is provided by the host application.
  const resolver = useMemo(() => {
    const r = antdResolver({} as any);
    r.register('Container', Container);
    return r;
  }, []);

  const getPopupContainer = useCallback(
    () => pageRoot ?? document.body,
    [pageRoot],
  );

  const handleRuntimeDebugEvent = useCallback((event: RuntimeDebugEvent) => {
    recordDebugEvent(fileId, event);
  }, [fileId, recordDebugEvent]);

  const runtimeOptions = useMemo(() => ({
    getPopupContainer,
    onDebugEvent: handleRuntimeDebugEvent,
    ...(gatewayLoader ? { gatewayLoader } : {}),
  }), [getPopupContainer, gatewayLoader, handleRuntimeDebugEvent]);

  const runtime = usePageRuntime(schema, runtimeOptions);

  const compiledBody = useMemo(
    () => compileSchema(schema.body, resolver),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [schema, resolver],
  );

  return (
    <div className="flex-1 flex flex-col overflow-hidden relative">
      {/* Preview toolbar */}
      <div className="h-8 bg-bg-sidebar border-b border-border-ide flex items-center justify-between px-3 shrink-0">
        <span className="text-[11px] text-text-secondary select-none">
          Preview: {fileName || schema.name || 'Untitled'}
        </span>
        <button
          type="button"
          className="flex items-center gap-1.5 px-2 py-1 rounded text-[11px] text-red-400 hover:bg-bg-activity-bar transition-colors"
          onClick={onExit}
        >
          <Square size={10} fill="currentColor" />
          Stop
        </button>
      </div>

      {/* Page render area */}
      <div className="flex-1 overflow-auto bg-white">
        <ShenbiPage
          schema={schema}
          resolver={resolver}
          runtime={runtime}
          compiledBody={compiledBody}
          onRootReady={setPageRoot}
        />
      </div>
    </div>
  );
}
