import { builtinContracts } from '../packages/schema/contracts/index';
import { gatewayNodeContracts } from '../packages/schema/contracts/gateway/nodes/index';
import { ACTION_CONTRACTS } from '../packages/schema/contracts/action-contracts';

console.log(
  JSON.stringify({
    page: builtinContracts.length,
    gateway: gatewayNodeContracts.length,
    flow: Object.keys(ACTION_CONTRACTS).length,
  }),
);
