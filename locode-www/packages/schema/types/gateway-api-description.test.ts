import { describe, expect, it } from 'vitest';
import {
  normalizeGatewayApiDescription,
  truncateGatewayApiDescription,
} from './gateway-api-description';

describe('API display summary storage normalization', () => {
  it.each([
    ['', ''],
    ['x'.repeat(256), 'x'.repeat(256)],
    ['x'.repeat(300), 'x'.repeat(256)],
    ['说明'.repeat(150), '说明'.repeat(128)],
    ['😀'.repeat(129), '😀'.repeat(128)],
    ['x'.repeat(255) + '😀tail', 'x'.repeat(255)],
    ['x'.repeat(254) + '😀tail', 'x'.repeat(254) + '😀'],
  ])('bounds only the summary without splitting the boundary pair', (input, expected) => {
    expect(truncateGatewayApiDescription(input)).toBe(expected);
  });

  it('retains executable text and detailed metadata and never mutates caller objects', () => {
    const detail = '详细正文😀'.repeat(300);
    const document = {
      meta: { optDesc: detail, fakeData: detail },
      description: detail,
      nodes: [{ kind: 'script', config: { script: detail, sql: detail, description: detail } }],
      extProps: { requestBody: { description: detail }, responses: [{ description: detail }] },
    };
    const original = structuredClone(document);
    const normalized = normalizeGatewayApiDescription(document);
    expect(normalized.meta.optDesc.length).toBeLessThanOrEqual(256);
    expect(normalized.meta.fakeData).toBe(detail);
    expect(normalized.description).toBe(detail);
    expect(normalized.nodes).toBe(document.nodes);
    expect(normalized.extProps).toBe(document.extProps);
    expect(document).toEqual(original);
    expect(normalizeGatewayApiDescription(normalized)).toBe(normalized);
  });

  it('preserves absent, null and empty summary values', () => {
    for (const document of [
      {},
      { meta: {} },
      { meta: { optDesc: null } },
      { meta: { optDesc: '' } },
    ]) {
      expect(normalizeGatewayApiDescription(document)).toBe(document);
    }
  });
});
