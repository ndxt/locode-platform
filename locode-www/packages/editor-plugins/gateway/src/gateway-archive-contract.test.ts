import { describe, expect, it } from 'vitest';
import fixture from '../../../../../locode-platform-core/src/test/resources/workspace/gateway-codec.json';
import contractData from '../../../../../locode-platform-core/src/main/resources/workspace/gateway-codec-contracts.json';
import {
  NODE_CONTRACTS,
  getContractInputs,
  getContractOutputs,
  getGatewayDefaultMeta,
} from './types';
import type { GatewayNodeKind } from './types';
import {
  backendDraftToGatewayDocument,
  gatewayDocumentToBackendFlow,
  buildGatewayExtProps,
} from './backend-flow';

describe('gateway editor and backend format contract', () => {
  it.each([false, true])(
    'keeps the shared fixture aligned with the editor (stored=%s)',
    (stored) => {
      const source = stored ? fixture.storedSource : fixture.source;
      const document = backendDraftToGatewayDocument(source);
      expect(document).toEqual(stored ? fixture.storedDocument : fixture.document);
      expect(gatewayDocumentToBackendFlow(document)).toEqual(
        stored ? fixture.storedPersisted : fixture.persisted,
      );
      expect(buildGatewayExtProps(document, source.extProps)).toEqual(fixture.extProps);
    },
  );

  it('keeps every generated node type and default port aligned with frontend contracts', () => {
    const contracts = Object.fromEntries(
      Object.entries(NODE_CONTRACTS).map(([kind, contract]) => {
        const backend = gatewayDocumentToBackendFlow({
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
        });
        const restored = backendDraftToGatewayDocument({ dataOptDescJson: backend });
        expect(restored.nodes[0]?.kind, `native roundtrip for ${kind}`).toBe(kind);
        return [
          kind,
          {
            input: getContractInputs(contract)[0]?.id ?? 'input',
            output: getContractOutputs(contract)[0]?.id ?? 'output',
            backendType: backend.nodes[0]!.type,
          },
        ];
      }),
    );
    expect({ defaults: getGatewayDefaultMeta(), contracts }).toEqual(contractData);
  });
});
