/** 在 locode-www/packages/locode-mcp 下执行：node --import tsx ../../scripts/generate-workspace-gateway-contracts.ts */
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  NODE_CONTRACTS,
  getContractInputs,
  getContractOutputs,
  getGatewayDefaultMeta,
} from '../packages/editor-plugins/gateway/src/types';
import { gatewayDocumentToBackendFlow } from '../packages/editor-plugins/gateway/src/backend-flow';
import type { GatewayNodeKind } from '../packages/editor-plugins/gateway/src/types';

const contracts = Object.fromEntries(
  Object.entries(NODE_CONTRACTS).map(([kind, contract]) => [
    kind,
    {
      input: getContractInputs(contract)[0]?.id ?? 'input',
      output: getContractOutputs(contract)[0]?.id ?? 'output',
      backendType: gatewayDocumentToBackendFlow({
        id: 'api',
        name: 'API',
        type: 'api-gateway',
        nodes: [
          {
            id: 'node',
            kind: kind as GatewayNodeKind,
            label: 'Node',
            position: { x: 0, y: 0 },
            config: {},
          },
        ],
        edges: [],
      }).nodes[0]!.type,
    },
  ]),
);
const folder = fileURLToPath(
  new URL('../../locode-platform-core/src/main/resources/workspace/', import.meta.url),
);
mkdirSync(folder, { recursive: true });
writeFileSync(
  `${folder}/gateway-codec-contracts.json`,
  `${JSON.stringify({ defaults: getGatewayDefaultMeta(), contracts }, null, 2)}\n`,
);
