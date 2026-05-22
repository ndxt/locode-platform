import type { InspectorTabRenderContext } from '@shenbi/editor-plugin-api';
import { FlowPropsPanel } from '../components/FlowPropsPanel';

export interface InstanceConfigPanelProps {
  context: InspectorTabRenderContext;
}

export function InstanceConfigPanel({ context }: InstanceConfigPanelProps) {
  return (
    <FlowPropsPanel
      pluginContext={context.environment?.pluginContext}
      currentFlowId={context.file?.id}
      currentFlowDocumentId={context.document?.schema?.id}
    />
  );
}
