import { beforeEach, describe, expect, it } from 'vitest';
import { buildApplicationsRuntimeUrl } from './PageCanvasRenderer';

describe('buildApplicationsRuntimeUrl', () => {
  beforeEach(() => {
    window.history.replaceState({}, '', '/editor');
  });

  it('uses hash routing for the applications runtime page', () => {
    window.history.replaceState({}, '', '/editor?id=app-1&token=token-1&unit=unit-1');

    const url = buildApplicationsRuntimeUrl('page-1');

    expect(url).toContain('/locode/v2/applications/#/app/app-1/page/page-1?');
    expect(url).toContain('token=token-1');
    expect(url).toContain('unit=unit-1');
  });

  it('uses hash routing without application id', () => {
    const url = buildApplicationsRuntimeUrl('page-1');

    expect(url).toContain('/locode/v2/applications/#/page/page-1');
  });
});
