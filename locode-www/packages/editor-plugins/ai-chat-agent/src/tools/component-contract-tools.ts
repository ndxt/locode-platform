import {
  builtinContracts,
  getBuiltinContract,
  type ComponentContract,
  type ContractProp,
} from '@shenbi/schema';
import type { AgentTool } from './types';

interface ContractPropSummary {
  type: ContractProp['type'];
  required?: boolean;
  allowExpression?: boolean;
  enum?: unknown[];
}

interface ComponentContractSummary {
  componentType: string;
  category?: string;
  runtimeType?: string;
  usageScenario?: string;
  props: Record<string, ContractPropSummary>;
  events: string[];
  children?: ComponentContract['children'];
  slots: string[];
}

function isPageComponentContract(contract: ComponentContract): boolean {
  return !contract.componentType.startsWith('Gateway.');
}

function summarizeProps(props: ComponentContract['props']): Record<string, ContractPropSummary> {
  return Object.fromEntries(
    Object.entries(props ?? {}).map(([name, prop]) => [
      name,
      {
        type: prop.type,
        ...(prop.required !== undefined ? { required: prop.required } : {}),
        ...(prop.allowExpression !== undefined ? { allowExpression: prop.allowExpression } : {}),
        ...(prop.enum ? { enum: prop.enum } : {}),
      },
    ]),
  );
}

function summarizeContract(contract: ComponentContract): ComponentContractSummary {
  return {
    componentType: contract.componentType,
    ...(contract.category ? { category: contract.category } : {}),
    ...(contract.runtimeType ? { runtimeType: contract.runtimeType } : {}),
    ...(contract.usageScenario ? { usageScenario: contract.usageScenario } : {}),
    props: summarizeProps(contract.props),
    events: Object.keys(contract.events ?? {}),
    ...(contract.children ? { children: contract.children } : {}),
    slots: Object.keys(contract.slots ?? {}),
  };
}

function getPageContracts(): ComponentContract[] {
  return builtinContracts.filter(isPageComponentContract);
}

function normalizeComponentTypes(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return Array.from(
    new Set(value.map((item) => (typeof item === 'string' ? item.trim() : '')).filter(Boolean)),
  );
}

export function createComponentContractTools(): AgentTool[] {
  return [
    {
      name: 'list_component_contracts',
      description:
        'List lightweight summaries for available page component contracts from @shenbi/schema. Gateway.* contracts are excluded.',
      inputSchema:
        '{ "category"?: "layout" | "general" | "navigation" | "data-entry" | "data-display" | "feedback" | "chart" | "other" }',
      async execute(input) {
        const category = typeof input.category === 'string' ? input.category : '';
        const contracts = getPageContracts()
          .filter((contract) => !category || contract.category === category)
          .map(summarizeContract);

        return {
          summary:
            contracts.length > 0
              ? `Found ${contracts.length} page component contract(s)`
              : 'No page component contracts found',
          output: {
            contracts,
          },
        };
      },
    },
    {
      name: 'read_component_contracts',
      description:
        'Read full page ComponentContract definitions by component type from @shenbi/schema. Gateway.* contracts are not available to page specialists.',
      inputSchema: '{ "componentTypes": ["Table", "Form", "Form.Item"] }',
      async execute(input) {
        const componentTypes = normalizeComponentTypes(input.componentTypes);
        if (componentTypes.length === 0) {
          throw new Error('read_component_contracts requires componentTypes');
        }

        const contracts: ComponentContract[] = [];
        const missingComponentTypes: string[] = [];
        for (const componentType of componentTypes) {
          const contract = getBuiltinContract(componentType);
          if (!contract || !isPageComponentContract(contract)) {
            missingComponentTypes.push(componentType);
            continue;
          }
          contracts.push(contract);
        }

        return {
          summary:
            missingComponentTypes.length > 0
              ? `Read ${contracts.length} page component contract(s), missing ${missingComponentTypes.length}`
              : `Read ${contracts.length} page component contract(s)`,
          output: {
            contracts,
            missingComponentTypes,
          },
        };
      },
    },
  ];
}
