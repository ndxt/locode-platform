import { ScenarioRuntimeView } from '../runtime/ScenarioRuntimeView';
import type { PageSchema } from '@shenbi/schema';

interface PreviewCanvasStageProps {
  appMode: string;
  activeScenario: string;
  schema: PageSchema;
  shellGenerationLock: boolean;
  shellGenerationReason: string;
  fileId?: string;
  debugActive?: boolean;
  debugRunEpoch?: number;
}

export function PreviewCanvasStage({
  appMode,
  activeScenario,
  schema,
  shellGenerationLock,
  shellGenerationReason,
  fileId,
  debugActive,
  debugRunEpoch,
}: PreviewCanvasStageProps) {
  return (
    <div className="relative min-h-full">
      {shellGenerationLock ? (
        <div className="absolute right-3 top-3 z-20 rounded border border-blue-500/40 bg-bg-panel/90 px-3 py-1.5 text-[11px] text-text-secondary shadow-sm">
          {shellGenerationReason}
        </div>
      ) : null}
      <div className={shellGenerationLock ? 'pointer-events-none select-none' : undefined}>
        <ScenarioRuntimeView
          key={`${appMode}:${fileId ?? activeScenario}:${debugRunEpoch ?? 0}`}
          schema={schema}
          {...(fileId !== undefined ? { fileId } : {})}
          {...(debugActive !== undefined ? { debugActive } : {})}
          {...(debugRunEpoch !== undefined ? { debugRunEpoch } : {})}
        />
      </div>
    </div>
  );
}
