import { previewText, usePreviewLocale } from '../frontend-i18n';
import { ScenarioRuntimeView } from '../runtime/ScenarioRuntimeView';
import type { PageSchema, PageSurface } from '@shenbi/schema';
import type { GatewayExecutor } from '@shenbi/engine';
import { usePageDebugRuntimeContext, usePageDebugStore } from '@shenbi/editor-ui';
import { useMemo } from 'react';

interface PreviewCanvasStageProps {
  appMode: string;
  activeScenario: string;
  schema: PageSchema;
  surface?: PageSurface | undefined;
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
  systemPickerFetcher?: typeof fetch;
  applicationId?: string;
  topUnit?: string;
}

export function PreviewCanvasStage(props: PreviewCanvasStageProps) {
  usePreviewLocale();
  const {
    appMode,
    activeScenario,
    schema,
    surface,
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
    systemPickerFetcher,
    applicationId,
    topUnit,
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
  const isContentViewport = schema.viewport?.mode === 'content';
  const rootClassName = isContentViewport
    ? 'relative flex w-full flex-col'
    : 'relative flex h-full min-h-screen w-full flex-col';
  const runtimeSlotClassName = [
    'min-h-0',
    isContentViewport ? '' : 'flex-1',
    shellGenerationLock ? 'pointer-events-none select-none' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div className={rootClassName}>
      {shellGenerationLock ? (
        <div className="absolute right-3 top-3 z-20 rounded border border-blue-500/40 bg-bg-panel/90 px-3 py-1.5 text-[11px] text-text-secondary shadow-sm">
          {shellGenerationReason}
        </div>
      ) : null}
      <div className={runtimeSlotClassName}>
        <ScenarioRuntimeView
          key={`${appMode}:${currentFileId}:${effectiveDebugRunEpoch}:${mockParamsJson || ''}`}
          schema={schema}
          {...(surface ? { surface } : {})}
          {...(fileId !== undefined ? { fileId } : {})}
          debugActive={effectiveDebugActive}
          debugRunEpoch={effectiveDebugRunEpoch}
          designMode={!effectiveDebugActive}
          {...(gatewayLoader ? { gatewayLoader } : {})}
          {...(gatewayExecutor ? { gatewayExecutor } : {})}
          {...(fileLoader ? { fileLoader } : {})}
          {...(activeSubviewTreeId ? { activeSubviewTreeId } : {})}
          {...(forcedOpenDialogId ? { forcedOpenDialogId } : {})}
          {...(systemPickerFetcher ? { systemPickerFetcher } : {})}
          {...(applicationId ? { applicationId } : {})}
          {...(topUnit ? { topUnit } : {})}
          {...(mockParams ? { mockParams } : {})}
        />
      </div>
    </div>
  );
}
