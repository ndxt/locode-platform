import { FlowOutlinePanel } from '../flow/FlowOutlinePanel';
import { InstanceOutlinePanel } from '../instance/InstanceOutlinePanel';
import type { FlowCatalogsPanelProps } from '../types';

export function FlowCatalogsPanel({ context }: FlowCatalogsPanelProps) {
  if (context.file?.type === 'workflow.instance') {
    return <InstanceOutlinePanel context={context} />;
  }
  return <FlowOutlinePanel context={context} />;
}
