import { describe, expect, it } from 'vitest';
import { resolvePageSchemaSurface, type PageSchema } from './page';

describe('resolvePageSchemaSurface', () => {
  it('prefers explicit schema surface over caller-provided surface', () => {
    expect(resolvePageSchemaSurface({ surface: 'mobile' }, 'page')).toBe('mobile');
    expect(resolvePageSchemaSurface({ surface: 'page' }, 'mobile')).toBe('page');
  });

  it('uses caller-provided surface before viewport compatibility fallback', () => {
    const narrowContentViewport: Pick<PageSchema, 'viewport'> = {
      viewport: { mode: 'content', widthMode: 'fixed', width: 375 },
    };

    expect(resolvePageSchemaSurface(narrowContentViewport, 'page')).toBe('page');
    expect(resolvePageSchemaSurface(narrowContentViewport, 'mobile')).toBe('mobile');
  });

  it('falls back to mobile for legacy phone-width content viewports', () => {
    expect(
      resolvePageSchemaSurface({
        viewport: { mode: 'content', widthMode: 'fixed', width: 375 },
      }),
    ).toBe('mobile');
  });

  it('defaults to page when there is no explicit or compatible mobile signal', () => {
    expect(resolvePageSchemaSurface(undefined)).toBe('page');
    expect(resolvePageSchemaSurface({ viewport: { mode: 'fixed', width: 375 } })).toBe('page');
  });
});
