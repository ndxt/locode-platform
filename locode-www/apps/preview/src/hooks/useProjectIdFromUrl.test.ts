import { describe, expect, it } from 'vitest';
import {
  buildCanonicalProjectUrl,
  buildProjectUrl,
  parseProjectIdFromUrl,
} from './useProjectIdFromUrl';

describe('parseProjectIdFromUrl', () => {
  it('returns null for root path', () => {
    expect(parseProjectIdFromUrl('/')).toBeNull();
  });

  it('returns null for empty path', () => {
    expect(parseProjectIdFromUrl('')).toBeNull();
  });

  it('extracts project ID from simple path', () => {
    expect(parseProjectIdFromUrl('/local-123')).toBe('local-123');
  });

  it('extracts project ID from id query parameter', () => {
    expect(parseProjectIdFromUrl('/locode/shenbi/?id=Pqh3662y')).toBe('Pqh3662y');
  });

  it('falls back to applicationId for legacy links', () => {
    expect(parseProjectIdFromUrl('/locode/shenbi/?applicationId=Pqh3662y')).toBe('Pqh3662y');
  });

  it('prefers id when id and applicationId both exist', () => {
    expect(parseProjectIdFromUrl('/locode/shenbi/?id=canonical&applicationId=legacy')).toBe(
      'canonical',
    );
  });

  it('extracts project ID from path with trailing slash', () => {
    expect(parseProjectIdFromUrl('/gitlab-42/')).toBe('gitlab-42');
  });

  it('extracts project ID ignoring deeper segments', () => {
    expect(parseProjectIdFromUrl('/my-project/some/path')).toBe('my-project');
  });
});

describe('buildCanonicalProjectUrl', () => {
  it('returns null when the URL is already canonical', () => {
    expect(buildCanonicalProjectUrl('/locode/shenbi/', '?id=Pqh3662y')).toBeNull();
  });

  it('rewrites legacy applicationId-only URLs to id-only URLs', () => {
    expect(
      buildCanonicalProjectUrl(
        '/locode/shenbi/',
        '?applicationId=Pqh3662y&moduleId=mod-1&resourceType=page&unit=unit-1&token=token-1',
      ),
    ).toBe('/locode/shenbi/?id=Pqh3662y&moduleId=mod-1&resourceType=page');
  });

  it('drops redundant applicationId when both params are present', () => {
    expect(
      buildCanonicalProjectUrl(
        '/locode/shenbi/',
        '?id=Pqh3662y&applicationId=Pqh3662y&fileId=file-1&unit=unit-1&token=token-1',
      ),
    ).toBe('/locode/shenbi/?id=Pqh3662y&fileId=file-1');
  });

  it('keeps id as source of truth when id and applicationId conflict', () => {
    expect(
      buildCanonicalProjectUrl(
        '/locode/shenbi/',
        '?id=canonical&applicationId=legacy&unit=unit-1&token=token-1&moduleName=%E5%90%8E%E5%8F%B0%E8%B5%84%E6%BA%90',
      ),
    ).toBe('/locode/shenbi/?id=canonical&moduleName=%E5%90%8E%E5%8F%B0%E8%B5%84%E6%BA%90');
  });

  it('strips one-time bootstrap auth params even when no project id is present', () => {
    expect(
      buildCanonicalProjectUrl(
        '/locode/shenbi/',
        '?token=token-1&unit=unit-1&moduleName=%E5%90%8E%E5%8F%B0%E8%B5%84%E6%BA%90',
      ),
    ).toBe('/locode/shenbi/?topUnit=unit-1&moduleName=%E5%90%8E%E5%8F%B0%E8%B5%84%E6%BA%90');
  });

  it('keeps canonical admin topUnit URLs unchanged', () => {
    expect(buildCanonicalProjectUrl('/locode/shenbi/', '?topUnit=tenant-a')).toBeNull();
  });

  it('rewrites legacy admin entry params to canonical topUnit', () => {
    expect(
      buildCanonicalProjectUrl('/locode/shenbi/', '?unit=tenant-a&moduleName=admin'),
    ).toBe('/locode/shenbi/?topUnit=tenant-a&moduleName=admin');
  });
});

describe('buildProjectUrl', () => {
  it('builds canonical project URLs using id only', () => {
    expect(buildProjectUrl('Pqh3662y')).toBe('/?id=Pqh3662y');
  });
});
