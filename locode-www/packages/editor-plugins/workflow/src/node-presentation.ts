import { workflowResources, workflowText } from './i18n';
import type { FlowNodeDefinition } from './types';
const displayKeys = {
  start: { label: 'nodes.start.label', description: 'nodes.start.description' },
  commonly: { label: 'nodes.commonly.label', description: 'nodes.commonly.description' },
  auto: { label: 'nodes.auto.label', description: 'nodes.auto.description' },
  child: { label: 'nodes.child.label', description: 'nodes.child.description' },
  synchro: { label: 'nodes.synchro.label', description: 'nodes.synchro.description' },
  end: { label: 'nodes.end.label', description: 'nodes.end.description' },
  branch: { label: 'nodes.branch.label', description: 'nodes.branch.description' },
  parallel: { label: 'nodes.parallel.label', description: 'nodes.parallel.description' },
  instance: { label: 'nodes.instance.label', description: 'nodes.instance.description' },
  converge: { label: 'nodes.converge.label', description: 'nodes.converge.description' },
  youli: { label: 'nodes.youli.label', description: 'nodes.youli.description' },
} as const;
export function getFlowNodePresentation(definition: FlowNodeDefinition): FlowNodeDefinition {
  const keys = displayKeys[definition.type];
  return {
    ...definition,
    label:
      workflowResources['zh-CN'][keys.label] === definition.label
        ? workflowText(keys.label)
        : definition.label,
    description:
      workflowResources['zh-CN'][keys.description] === definition.description
        ? workflowText(keys.description)
        : definition.description,
  };
}
