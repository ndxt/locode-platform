import { describe, expect, it } from 'vitest';
import { getBuiltinContract, type PageSchema } from '@shenbi/schema';
import { applyModelQuickInsertPreset, createModelQuickInsertPreview } from './model-quick-insert';

function createPageSchema(overrides: Partial<PageSchema> = {}): PageSchema {
  return {
    id: 'current-page',
    name: 'Current Page',
    paramsSchema: {
      recordId: { kind: 'string' },
    },
    state: {
      mode: { type: 'string' },
    },
    body: [],
    ...overrides,
  };
}

function createTargetPageSchema(): PageSchema {
  return {
    id: 'detail-page',
    name: 'Detail Page',
    params: {
      fallbackText: 'default',
    },
    paramsSchema: {
      recordId: { kind: 'string' },
      mode: { kind: 'string' },
      fallbackText: { kind: 'string' },
      missing: { kind: 'number' },
    },
    body: [],
  };
}

describe('model quick insert preset', () => {
  it('builds param preview from target page and current context', () => {
    const preview = createModelQuickInsertPreview(createPageSchema(), {
      fileId: 'detail-page',
      pageLabel: 'Detail Page',
      targetPageSchema: createTargetPageSchema(),
    });

    expect(preview.pageLabel).toBe('Detail Page');
    expect(preview.params).toEqual([
      expect.objectContaining({
        key: 'recordId',
        value: '{{ params.recordId }}',
        source: 'params',
      }),
      expect.objectContaining({ key: 'mode', value: '{{ state.mode }}', source: 'state' }),
      expect.objectContaining({ key: 'fallbackText', value: 'default', source: 'default' }),
      expect.objectContaining({ key: 'missing', value: null, source: 'default' }),
    ]);
  });

  it('inserts model node with fileId and generated params', () => {
    const contract = getBuiltinContract('Model');
    expect(contract).toBeTruthy();

    const result = applyModelQuickInsertPreset(createPageSchema(), {
      contract: contract!,
      fileId: 'detail-page',
      pageLabel: 'Detail Page',
      targetPageSchema: createTargetPageSchema(),
      insertPosition: { index: 0 },
    });

    const body = result.schema.body;
    const modelNode = Array.isArray(body) ? body[0] : body;
    expect(modelNode?.component).toBe('Model');
    expect(modelNode?.props).toEqual(
      expect.objectContaining({
        fileId: 'detail-page',
        params: {
          recordId: '{{ params.recordId }}',
          mode: '{{ state.mode }}',
          fallbackText: 'default',
          missing: null,
        },
      }),
    );
  });
});
