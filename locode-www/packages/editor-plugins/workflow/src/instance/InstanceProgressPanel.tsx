import { useFlowInspectorState } from '../flow-store';
import { InstanceProgressContent } from './InstanceProgressContent';

export function InstanceProgressPanel() {
  const state = useFlowInspectorState();
  return (
    <InstanceProgressContent
      node={state.progressNode ?? state.selectedNode}
      records={state.progressRecords}
      loading={state.progressLoading}
      error={state.progressError}
      flowInstId={state.flowInstId}
    />
  );
}
