import { useCurrentLocale } from '@shenbi/i18n';
import type { InspectorTabRenderContext, SidebarTabRenderContext } from '@shenbi/editor-plugin-api';
import { FlowContextPanel } from '../flow/FlowContextPanel';
import { useFlowInspectorState } from '../flow-store';
import { InstanceContextPanel } from '../instance/InstanceContextPanel';
import type { FlowParamsPanelContext } from '../types';

export function FlowParamsPanel({ context }: { context: FlowParamsPanelContext }) {
  const locale = useCurrentLocale();
  const inspectorState = useFlowInspectorState();
  const isInstanceContext = inspectorState.mode === 'instance' && context.file?.type !== 'flow';

  if (isInstanceContext) {
    return <InstanceContextPanel context={context as InspectorTabRenderContext} />;
  }

  return <FlowContextPanel context={context as SidebarTabRenderContext} />;
}
