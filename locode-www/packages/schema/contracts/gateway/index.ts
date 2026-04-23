import type { GatewayNodeContract } from './shared';
import { mergeGatewayNodeProps } from './shared';
import { gatewayNodeContracts } from './nodes';

export * from './shared';
export { getFocusedProps } from './nodes';

export const gatewayContracts: GatewayNodeContract[] = gatewayNodeContracts.map((contract) => ({
  ...contract,
  props: mergeGatewayNodeProps(contract.props),
}));

/** Quick lookup by componentType */
export const gatewayContractMap: Record<string, GatewayNodeContract> = Object.fromEntries(
  gatewayContracts.map((contract) => [contract.componentType, contract]),
);

/** Quick lookup by runtime kind (e.g. 'start', 'sql-query') */
export const gatewayContractByKind: Record<string, GatewayNodeContract> = Object.fromEntries(
  gatewayContracts.map((contract) => [contract.nodeType, contract]),
);

/** Get gateway contract by componentType */
export function getGatewayContract(componentType: string): GatewayNodeContract | undefined {
  return gatewayContractMap[componentType];
}

/** Get gateway contract by runtime kind */
export function getGatewayContractByKind(kind: string): GatewayNodeContract | undefined {
  return gatewayContractByKind[kind];
}
