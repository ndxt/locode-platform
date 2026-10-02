/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  buildApplicationDocumentsEntryUrl,
  buildApplicationRuntimeEntryUrl,
  buildApplicationSwaggerEntryUrl,
} from './application-runtime-url';

beforeEach(() => {
  vi.stubEnv('DEV', false);
  vi.stubEnv('VITE_APPLICATIONS_ORIGIN', undefined);
  vi.stubEnv('VITE_APPLICATIONS_PUBLIC_BASE', undefined);
  vi.stubEnv('VITE_DOCUMENTS_PUBLIC_BASE', undefined);
});

describe('buildApplicationRuntimeEntryUrl', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it('uses the configured local applications origin in dev', () => {
    vi.stubEnv('DEV', true);
    vi.stubEnv('VITE_APPLICATIONS_ORIGIN', 'http://localhost:8888');

    expect(buildApplicationRuntimeEntryUrl('app-1')).toBe(
      'http://localhost:8888/applications/#/app/app-1',
    );
  });

  it('uses the current origin in dev without configured origin', () => {
    expect(
      buildApplicationRuntimeEntryUrl('app-1', {
        isLocalDev: true,
        currentOrigin: 'http://localhost:5173',
      }),
    ).toBe('http://localhost:5173/applications/#/app/app-1');
  });

  it('keeps the configured dev origin ahead of the current editor origin', () => {
    vi.stubEnv('VITE_APPLICATIONS_ORIGIN', 'http://runtime.example:8890');

    expect(
      buildApplicationRuntimeEntryUrl('app-1', {
        isLocalDev: true,
        currentOrigin: 'http://localhost:5173',
      }),
    ).toBe('http://runtime.example:8890/applications/#/app/app-1');
  });

  it('allows an explicit dev origin to override the configured origin', () => {
    vi.stubEnv('VITE_APPLICATIONS_ORIGIN', 'http://runtime.example:8890');

    expect(
      buildApplicationRuntimeEntryUrl('app-1', {
        isLocalDev: true,
        applicationsOrigin: 'http://localhost:8888',
        currentOrigin: 'http://localhost:5173',
      }),
    ).toBe('http://localhost:8888/applications/#/app/app-1');
  });

  it('uses the production applications path by default outside dev', () => {
    expect(buildApplicationRuntimeEntryUrl('app-1', { isLocalDev: false })).toBe(
      '/locode2/applications/#/app/app-1',
    );
  });

  it('uses the configured public applications base outside dev', () => {
    expect(
      buildApplicationRuntimeEntryUrl('app-1', {
        isLocalDev: false,
        applicationsPublicBase: '/locode/v2/applications/',
      }),
    ).toBe('/locode/v2/applications/#/app/app-1');
  });

  it('encodes the application id route segment', () => {
    expect(
      buildApplicationRuntimeEntryUrl('app/with space', {
        isLocalDev: false,
        applicationsPublicBase: '/locode/v2/applications/',
      }),
    ).toBe('/locode/v2/applications/#/app/app%2Fwith%20space');
  });

  it('keeps token and unit inside the hash query', () => {
    expect(
      buildApplicationRuntimeEntryUrl('app-1', {
        isLocalDev: false,
        token: 'token +/=',
        unit: 'unit/1',
      }),
    ).toBe('/locode2/applications/#/app/app-1?token=token+%2B%2F%3D&unit=unit%2F1');
  });

  it('marks an editor application preview as an explicit draft preview', () => {
    expect(
      buildApplicationRuntimeEntryUrl('app-1', {
        isLocalDev: false,
        draftPreview: true,
        token: 'token-1',
      }),
    ).toBe('/locode2/applications/#/app/app-1?__locodePreview=draft&token=token-1');
  });

  it('omits blank auth values', () => {
    expect(
      buildApplicationRuntimeEntryUrl('app-1', {
        isLocalDev: false,
        token: ' ',
        unit: '',
      }),
    ).toBe('/locode2/applications/#/app/app-1');
  });

  it('returns an empty string for an empty application id', () => {
    expect(buildApplicationRuntimeEntryUrl('  ', { isLocalDev: false })).toBe('');
  });
});

describe('buildApplicationSwaggerEntryUrl', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it('uses the configured local applications origin in dev', () => {
    vi.stubEnv('DEV', true);
    vi.stubEnv('VITE_APPLICATIONS_ORIGIN', 'http://localhost:8888');

    expect(buildApplicationSwaggerEntryUrl('app-1')).toBe(
      'http://localhost:8888/applications/#/swagger/app-1',
    );
  });

  it('uses the production applications path by default outside dev', () => {
    expect(buildApplicationSwaggerEntryUrl('app-1', { isLocalDev: false })).toBe(
      '/locode2/applications/#/swagger/app-1',
    );
  });

  it('encodes the application id route segment', () => {
    expect(
      buildApplicationSwaggerEntryUrl('app/with space', {
        isLocalDev: false,
        applicationsPublicBase: '/locode/v2/applications/',
      }),
    ).toBe('/locode/v2/applications/#/swagger/app%2Fwith%20space');
  });

  it('keeps token and unit inside the hash query', () => {
    expect(
      buildApplicationSwaggerEntryUrl('app-1', {
        isLocalDev: false,
        token: 'token +/=',
        unit: 'unit/1',
      }),
    ).toBe('/locode2/applications/#/swagger/app-1?token=token+%2B%2F%3D&unit=unit%2F1');
  });

  it('omits blank auth values', () => {
    expect(
      buildApplicationSwaggerEntryUrl('app-1', {
        isLocalDev: false,
        token: ' ',
        unit: '',
      }),
    ).toBe('/locode2/applications/#/swagger/app-1');
  });

  it('returns an empty string for an empty application id', () => {
    expect(buildApplicationSwaggerEntryUrl('  ', { isLocalDev: false })).toBe('');
  });
});

describe('buildApplicationDocumentsEntryUrl', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it('uses the current frontend origin', () => {
    expect(
      buildApplicationDocumentsEntryUrl('app-1', {
        currentOrigin: 'http://localhost:5173',
      }),
    ).toBe('http://localhost:5173/documents?id=app-1');
  });

  it('uses the relative documents path without a browser origin', () => {
    expect(
      buildApplicationDocumentsEntryUrl('app-1', {
        currentOrigin: '',
      }),
    ).toBe('/documents?id=app-1');
  });

  it('uses the configured public documents base outside the browser', () => {
    vi.stubEnv('VITE_DOCUMENTS_PUBLIC_BASE', '/locode2/documents/');

    expect(buildApplicationDocumentsEntryUrl('app-1', { currentOrigin: '' })).toBe(
      '/locode2/documents/?id=app-1',
    );
  });

  it('keeps document id inside the hash query', () => {
    expect(
      buildApplicationDocumentsEntryUrl('app/with space', {
        currentOrigin: 'http://localhost:5173',
        docId: 'doc/1',
      }),
    ).toBe('http://localhost:5173/documents?id=app%2Fwith+space&docId=doc%2F1');
  });

  it('includes the current tenant topUnit when provided', () => {
    expect(
      buildApplicationDocumentsEntryUrl('app-1', {
        currentOrigin: 'http://localhost:5173',
        topUnit: 'tenant-1',
      }),
    ).toBe('http://localhost:5173/documents?id=app-1&topUnit=tenant-1');
  });

  it('returns an empty string for an empty application id', () => {
    expect(buildApplicationDocumentsEntryUrl('  ')).toBe('');
  });
});
