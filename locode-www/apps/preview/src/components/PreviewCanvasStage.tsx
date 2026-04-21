import { ScenarioRuntimeView } from '../runtime/ScenarioRuntimeView';
import type { PageSchema } from '@shenbi/schema';
import type { GatewayExecutor } from '@shenbi/engine';
import { usePageDebugRuntimeContext, usePageDebugStore } from '@shenbi/editor-ui';
import { useMemo } from 'react';

interface PreviewCanvasStageProps {
  appMode: string;
  activeScenario: string;
  schema: PageSchema;
  shellGenerationLock: boolean;
  shellGenerationReason: string;
  fileId?: string;
  debugActive?: boolean;
  debugRunEpoch?: number;
  gatewayLoader?: (fileId: string) => Promise<Record<string, unknown>>;
  gatewayExecutor?: GatewayExecutor;
  fileLoader?: (fileId: string) => Promise<PageSchema>;
  activeSubviewTreeId?: string;
  forcedOpenDialogId?: string;
}

export function PreviewCanvasStage(props: PreviewCanvasStageProps) {
  const {
    appMode,
    activeScenario,
    schema,
    shellGenerationLock,
    shellGenerationReason,
    fileId,
    debugActive,
    debugRunEpoch,
    gatewayLoader,
    gatewayExecutor,
    fileLoader,
    activeSubviewTreeId,
    forcedOpenDialogId,
  } = props;
  const runtimeDebugContext = usePageDebugRuntimeContext();
  const effectiveDebugActive = debugActive ?? runtimeDebugContext.debugActive;
  const effectiveDebugRunEpoch = debugRunEpoch ?? runtimeDebugContext.debugRunEpoch;
  const currentFileId = fileId ?? activeScenario;
  const mockParamsJson = usePageDebugStore((state) => state.files[currentFileId]?.mockParamsJson);
  const mockParams = useMemo(() => {
    try {
      return mockParamsJson ? JSON.parse(mockParamsJson) : undefined;
    } catch {
      return undefined;
    }
  }, [mockParamsJson]);

  return (
    // min-h-full(100%) 依赖父级有明确高度，预览区父链常为 auto，会塌成内容高度；
    // 钻入 Drawer/Modal 为绝对定位时尤其明显。改用视口最小高度，与 iframe 内 100vh 一致。
    <div className="relative min-h-screen w-full">
      {shellGenerationLock ? (
        <div className="absolute right-3 top-3 z-20 rounded border border-blue-500/40 bg-bg-panel/90 px-3 py-1.5 text-[11px] text-text-secondary shadow-sm">
          {shellGenerationReason}
        </div>
      ) : null}
      <div className={shellGenerationLock ? 'pointer-events-none select-none' : undefined}>
        <ScenarioRuntimeView
          key={`${appMode}:${currentFileId}:${effectiveDebugRunEpoch}:${mockParamsJson || ''}`}
          schema={schema}
          {...(fileId !== undefined ? { fileId } : {})}
          debugActive={effectiveDebugActive}
          debugRunEpoch={effectiveDebugRunEpoch}
          designMode={!effectiveDebugActive}
          {...(gatewayLoader ? { gatewayLoader } : {})}
          {...(gatewayExecutor ? { gatewayExecutor } : {})}
          {...(fileLoader ? { fileLoader } : {})}
          {...(activeSubviewTreeId ? { activeSubviewTreeId } : {})}
          {...(forcedOpenDialogId ? { forcedOpenDialogId } : {})}
          {...(mockParams ? { mockParams } : {})}
        />
      </div>
    </div>
  );
}
