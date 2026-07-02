import type { GatewayNodeContract } from './shared';
import { mergeGatewayNodeProps } from './shared';
import { gatewayNodeContracts } from './nodes';

export * from './shared';
export * from './static-validation';
export { getFocusedProps } from './nodes';

/** Maps backend nodeType → frontend kind when they differ (for contracts without explicit kind) */
const NODE_TYPE_TO_KIND: Record<string, string> = {
  results: 'end',
  cycle: 'loop-start',
  'finish-cycle': 'loop-end',
};

export const gatewayContracts: GatewayNodeContract[] = gatewayNodeContracts.map((contract) => ({
  ...contract,
  kind: contract.kind ?? NODE_TYPE_TO_KIND[contract.nodeType] ?? contract.nodeType,
  props: mergeGatewayNodeProps(contract.props),
}));

/** Quick lookup by componentType */
export const gatewayContractMap: Record<string, GatewayNodeContract> = Object.fromEntries(
  gatewayContracts.map((contract) => [contract.componentType, contract]),
);

/** Quick lookup by runtime kind (e.g. 'start', 'end', 'loop-break') */
export const gatewayContractByKind: Record<string, GatewayNodeContract> = Object.fromEntries(
  gatewayContracts.map((contract) => [contract.kind, contract]),
);

/** Get gateway contract by componentType */
export function getGatewayContract(componentType: string): GatewayNodeContract | undefined {
  return gatewayContractMap[componentType];
}

/** Get gateway contract by runtime kind */
export function getGatewayContractByKind(kind: string): GatewayNodeContract | undefined {
  return gatewayContractByKind[kind];
}
