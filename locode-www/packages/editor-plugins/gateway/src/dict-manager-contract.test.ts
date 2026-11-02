import { describe, expect, it } from 'vitest';
import { backendDraftToGatewayDocument, gatewayDocumentToBackendFlow } from './backend-flow';
import type { GatewayDocumentSchema } from './types';
import { buildGatewayPaletteAssets } from './components/gateway-palette-assets';

describe('DictManager native contract', () => {
  it('is available in the system palette with the shared dict-manager drag identity', () => {
    const system = buildGatewayPaletteAssets('zh-CN').find((group) => group.id === 'system');
    const asset = system?.assets.find((entry) => entry.type === 'dict-manager');
    expect(asset?.visibility?.sidebar).toBe(true);
    expect(asset?.draggable).toBe(true);
    expect(asset?.name).toBe('DictManager');
    expect(asset?.dragPayload).toEqual(
      expect.objectContaining({
        kind: 'gateway-node',
        type: 'dict-manager',
        label: 'DictManager',
      }),
    );
    expect(system?.assets.some((entry) => entry.type === 'dictionary')).toBe(true);
  });

  it.each([
    ['item', 'create'],
    ['item', 'update'],
    ['item', 'delete'],
    ['catalog', 'create'],
    ['catalog', 'update'],
    ['catalog', 'delete'],
  ])('preserves %s/%s parameters through the backend format', (optObject, optType) => {
    const config = {
      optObject,
      optType,
      ...(optObject === 'catalog' && optType === 'create' ? {} : { catalogCode: 'status' }),
      ...(optObject === 'item' ? { dataCode: 'OPEN' } : {}),
      ...(optType === 'delete'
        ? {}
        : {
            data:
              optObject === 'item'
                ? { dataValue: 'Open', parentCode: null }
                : { catalogName: 'Status' },
          }),
    };
    const document: GatewayDocumentSchema = {
      id: 'dictionary-api',
      name: 'Dictionary maintenance',
      type: 'api-gateway',
      nodes: [
        {
          id: 'maintain',
          kind: 'dict-manager',
          label: 'DictManager',
          position: { x: 0, y: 0 },
          config,
        },
      ],
      edges: [],
    };
    const native = gatewayDocumentToBackendFlow(document);
    expect(native.nodes[0]?.type).toBe('dictManager');
    expect(native.nodes[0]?.callParams).toEqual(config);
    const restored = backendDraftToGatewayDocument({ dataOptDescJson: native });
    expect(restored.nodes[0]?.kind).toBe('dict-manager');
    expect(restored.nodes[0]?.config).toEqual(expect.objectContaining(config));
  });
});
