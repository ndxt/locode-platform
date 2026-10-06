import { useCurrentLocale } from '@shenbi/i18n';
import React from 'react';
import { SetterPanel } from '@shenbi/editor-plugin-setter';
import type { SchemaNode } from '@shenbi/schema';
import { useFlowInspectorState } from '../flow-store';

function toComponentName(type: string) {
  return `Workflow.${type.slice(0, 1).toUpperCase()}${type.slice(1)}`;
}

export function FlowLogicPanel() {
  const locale = useCurrentLocale();
  const inspectorState = useFlowInspectorState();
  const selectedNode = inspectorState.selectedNode;
  const setterNode = React.useMemo<SchemaNode | undefined>(() => {
    if (!selectedNode) {
      return undefined;
    }
    return {
      id: selectedNode.id,
      component: toComponentName(selectedNode.data.nodeType),
      props: {
        ...selectedNode.data.properties,
      } as SchemaNode['props'] & Record<string, unknown>,
    };
  }, [selectedNode]);
  const handlePatchProps = React.useCallback(
    (patch: Record<string, unknown>) => {
      if (!selectedNode || !inspectorState.onNodePropertiesChange) {
        return;
      }
      inspectorState.onNodePropertiesChange(selectedNode.id, patch);
    },
    [inspectorState, selectedNode],
  );

  return (
    <SetterPanel
      activeTab="logic"
      logicPanelMode="props-json-only"
      {...(setterNode ? { selectedNode: setterNode } : {})}
      {...(inspectorState.onNodePropertiesChange ? { onPatchProps: handlePatchProps } : {})}
    />
  );
}
