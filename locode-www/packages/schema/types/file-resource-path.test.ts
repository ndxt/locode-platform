import { describe, expect, it } from 'vitest';
import { buildFileBrowsePath, parseFileResourcePath } from './file-resource-path';

describe('file resource paths', () => {
  it('resolves a relative path against the current library and preserves file names', () => {
    expect(parseFileResourcePath('static/模板/ a +#%.xlsx ', 'app-1')).toEqual({
      libraryId: 'app-1',
      folderPath: 'static/模板',
      fileName: ' a +#%.xlsx ',
      path: 'static/模板/ a +#%.xlsx ',
    });
    expect(parseFileResourcePath('other:static/a.txt', 'app-1')?.libraryId).toBe('other');
  });

  it('encodes each browse route segment once', () => {
    expect(buildFileBrowsePath('static/模板/a +#%.xlsx', 'app-1')).toBe(
      '/file/browse/app-1/static/%E6%A8%A1%E6%9D%BF/a%20%2B%23%25.xlsx',
    );
    expect(buildFileBrowsePath('other:static/a.txt', 'app-1')).toBe(
      '/file/browse/other/static/a.txt',
    );
  });

  it.each(['', '/static/a.txt', 'static//a.txt', 'static/../a.txt', 'static/./a.txt', ':a.txt'])(
    'rejects ambiguous or escaping path %j',
    (value) => {
      expect(parseFileResourcePath(value, 'app-1')).toBeUndefined();
      expect(buildFileBrowsePath(value, 'app-1')).toBeUndefined();
    },
  );

  it('does not build a browse route without a library context', () => {
    expect(buildFileBrowsePath('static/a.txt', '')).toBeUndefined();
  });
});
