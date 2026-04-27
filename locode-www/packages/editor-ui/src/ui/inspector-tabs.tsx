import { type InspectorTabContribution } from '@shenbi/editor-plugin-api';
import { createBuiltinInspectorTabs } from '@shenbi/editor-plugin-setter';

export type {
  InspectorTabContribution,
  InspectorTabRenderContext,
} from '@shenbi/editor-plugin-api';

export function resolveInspectorTabs(
  extensions?: InspectorTabContribution[],
): InspectorTabContribution[] {
  return [...createBuiltinInspectorTabs(), ...(extensions ?? [])].sort(
    (left, right) => (left.order ?? 0) - (right.order ?? 0),
  );
}
