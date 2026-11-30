import { afterEach, describe, expect, it } from 'vitest';
import { DEFAULT_GATEWAY_DEBUG_DRAFT } from '../store/executionStore';
import {
  clearGatewayDebugHistory,
  getGatewayDebugHistoryKey,
  listGatewayDebugHistory,
  saveGatewayDebugHistory,
  type GatewayDebugHistoryScope,
} from './gatewayDebugHistory';

const scope: GatewayDebugHistoryScope = {
  environment: 'https://platform/api',
  userCode: 'U',
  applicationId: 'A',
  topUnit: 'tenant',
  isCurrent: () => true,
};
const target = { fileId: 'api::1', taskType: 'P', requestBodyType: 'obj' };
const draft = {
  ...DEFAULT_GATEWAY_DEBUG_DRAFT,
  bodyMode: 'formData' as const,
  query: '{"pageSize":"20","pageNo":"private-value","access_token":"private-value"}',
  formData: '{"password":"private-value"}',
  message: 'private-value',
  moduleParams: 'private-value',
  timerParams: 'private-value',
};

afterEach(() => window.localStorage.clear());

describe('Gateway history storage', () => {
  it('rejects an unknown or expired owner and ignores a copied or unscoped record', () => {
    window.localStorage.setItem(
      'shenbi.gateway.debugHistory.v1',
      '{"api::1::P::obj":[{"draft":{}}]}',
    );
    expect(listGatewayDebugHistory(scope, target)).toEqual([]);
    let current = true;
    const originalOwner = { ...scope, isCurrent: () => current };
    const [entry] = saveGatewayDebugHistory(originalOwner, target, draft);
    expect(entry!.input).toEqual({ bodyMode: 'formData', pageSize: '20' });
    expect(JSON.stringify(window.localStorage)).not.toContain('private-value');
    const firstKey = getGatewayDebugHistoryKey(scope, target)!;
    const secondOwner = { ...scope, userCode: 'V' };
    const secondKey = getGatewayDebugHistoryKey(secondOwner, target)!;
    window.localStorage.setItem(
      secondKey + entry!.id,
      window.localStorage.getItem(firstKey + entry!.id)!,
    );
    expect(listGatewayDebugHistory(secondOwner, target)).toEqual([]);

    current = false;
    expect(saveGatewayDebugHistory(originalOwner, target, draft)).toEqual([]);
    expect(clearGatewayDebugHistory(originalOwner, target)).toEqual([]);
    expect(listGatewayDebugHistory(originalOwner, target)).toEqual([]);
    expect(listGatewayDebugHistory(scope, target)).toHaveLength(1);
    for (const incomplete of [
      undefined,
      { ...scope, userCode: '' },
      { ...scope, topUnit: '' },
      { ...scope, applicationId: '' },
      { ...scope, environment: '' },
    ]) {
      expect(saveGatewayDebugHistory(incomplete, target, draft)).toEqual([]);
    }
    expect(saveGatewayDebugHistory(scope, { fileId: '' }, draft)).toEqual([]);
  });

  it('keeps only ten distinct pagination presets per owner, file and request type', () => {
    const other = { ...target, requestBodyType: 'file' };
    saveGatewayDebugHistory(scope, other, draft);
    for (let i = 1; i <= 11; i++) {
      saveGatewayDebugHistory(scope, target, { ...draft, query: JSON.stringify({ pageNo: i }) });
    }
    const result = listGatewayDebugHistory(scope, target);
    expect(result).toHaveLength(10);
    saveGatewayDebugHistory(scope, target, {
      ...draft,
      query: JSON.stringify({ pageNo: 11, extra: 'private-value' }),
    });
    expect(listGatewayDebugHistory(scope, target)).toHaveLength(10);
    expect(listGatewayDebugHistory(scope, { ...target, taskType: 'G' })).toEqual([]);
    expect(
      listGatewayDebugHistory({ ...scope, environment: 'https://platform/other' }, target),
    ).toEqual([]);
    clearGatewayDebugHistory(scope, target);
    expect(listGatewayDebugHistory(scope, other)).toHaveLength(1);
    expect(window.localStorage.length).toBe(1);
  });
});
