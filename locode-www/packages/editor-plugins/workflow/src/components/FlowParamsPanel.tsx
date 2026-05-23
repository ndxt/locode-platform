import type { SidebarTabRenderContext } from '@shenbi/editor-plugin-api';
import { FlowContextPanel } from '../flow/FlowContextPanel';

export function FlowParamsPanel({ context }: { context: SidebarTabRenderContext }) {
  return <FlowContextPanel context={context} />;
}
