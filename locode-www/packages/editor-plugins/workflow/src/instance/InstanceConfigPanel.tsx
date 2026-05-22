import { FlowPropsPanel } from '../components/FlowPropsPanel';
import type { InstanceConfigPanelProps } from '../types';

export function InstanceConfigPanel({ context }: InstanceConfigPanelProps) {
  return (
    <FlowPropsPanel
      pluginContext={context.environment?.pluginContext}
      currentFlowId={context.file?.id}
      currentFlowDocumentId={context.document?.schema?.id}
    />
  );
}
