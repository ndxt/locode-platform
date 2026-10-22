import { describe, expect, it } from 'vitest';
import { getVditorAssetBase } from './vditor-assets';

describe('Vditor local asset URL', () => {
  it('stays under each host public base instead of the current document route', () => {
    expect(getVditorAssetBase('/')).toBe('/vendor/vditor');
    expect(getVditorAssetBase('/locode2/')).toBe('/locode2/vendor/vditor');
    expect(getVditorAssetBase('/locode2/applications/')).toBe(
      '/locode2/applications/vendor/vditor',
    );
    expect(getVditorAssetBase('/locode/shell')).toBe('/locode/shell/vendor/vditor');
  });
});
