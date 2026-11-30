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

  it.each(['/home', '/admin', '/ide', '/ide/', '/documents/', '/helpdoc'])(
    'does not interpret the page name %s as an application ID',
    (path) => expect(parseProjectIdFromUrl(path)).toBeNull(),
  );

  it('reads an encoded project ID only on the IDE route', () => {
    expect(parseProjectIdFromUrl('/ide?id=a%2Fb#editor')).toBe('a/b');
    expect(parseProjectIdFromUrl('/?id=app')).toBeNull();
    expect(parseProjectIdFromUrl('/admin?id=app')).toBeNull();
    expect(parseProjectIdFromUrl('/ide?applicationId=app')).toBeNull();
  });
});

describe('buildCanonicalProjectUrl', () => {
  it('removes one-time bootstrap data from an IDE link without losing its selected file', () => {
    expect(
      buildCanonicalProjectUrl('/ide', '?id=app&fileId=file&topUnit=tenant&token=t', '#editor'),
    ).toBe('/ide?id=app&fileId=file#editor');
  });

  it('keeps the selected tenant on the admin route', () => {
    expect(buildCanonicalProjectUrl('/admin', '?topUnit=tenant&token=t')).toBe(
      '/admin?topUnit=tenant',
    );
    expect(buildCanonicalProjectUrl('/admin', '?topUnit=tenant')).toBeNull();
  });
});

describe('buildProjectUrl', () => {
  it('builds canonical project URLs using id only', () => {
    expect(buildProjectUrl('Pqh3662y')).toBe('/ide?id=Pqh3662y');
  });
});
