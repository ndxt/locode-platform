import { lazy, Suspense, useMemo, type CSSProperties } from 'react';
import { useCurrentLocale } from '@shenbi/i18n';
import Spin from 'antd/es/spin';
import { runtimeComponentText } from './i18n';
import { readFlowInstanceSnapshot } from './flow-instance-data';

const DesignerInstanceView = lazy(() =>
  import('@shenbi/editor-plugin-workflow/instance-view').then(({ FlowInstanceView }) => ({
    default: FlowInstanceView,
  })),
);

export interface FlowInstanceViewProps {
  data?: unknown;
  height?: number;
  fitView?: boolean;
  showMinimap?: boolean;
  showLegend?: boolean;
  emptyText?: string;
  className?: string;
  style?: CSSProperties;
}

/** Transport boundary for PageSchema; rendering belongs to the workflow designer. */
export function FlowInstanceView({ data, ...props }: FlowInstanceViewProps) {
  const locale = useCurrentLocale();
  const snapshot = useMemo(() => readFlowInstanceSnapshot(data), [data, locale]);
  const height = Number.isFinite(props.height) ? Math.max(240, props.height!) : 520;
  return (
    <Suspense
      fallback={
        <div role="status" style={{ height, display: 'grid', placeItems: 'center' }}>
          <Spin />
        </div>
      }
    >
      <DesignerInstanceView
        {...props}
        emptyText={props.emptyText ?? runtimeComponentText('noWorkflowGraphData')}
        data={snapshot.data}
        error={snapshot.error}
      />
    </Suspense>
  );
}
