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
  vi.stubEnv('VITE_APPLICATIONS_DEV_PORT', undefined);
  vi.stubEnv('VITE_APPLICATIONS_PUBLIC_BASE', undefined);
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
      'http://localhost:8888/applications/app-1/app',
    );
  });

  it('keeps the LAN host and uses the runtime port in dev', () => {
    vi.stubEnv('VITE_APPLICATIONS_DEV_PORT', '8890');
    expect(
      buildApplicationRuntimeEntryUrl('app-1', {
        isLocalDev: true,
        currentOrigin: 'http://192.168.133.23:5173',
      }),
    ).toBe('http://192.168.133.23:8890/applications/app-1/app');
  });

  it('keeps the current protocol with a custom development runtime port', () => {
    vi.stubEnv('VITE_APPLICATIONS_DEV_PORT', '9010');
    expect(
      buildApplicationRuntimeEntryUrl('app-1', {
        isLocalDev: true,
        currentOrigin: 'https://dev.example:5173',
      }),
    ).toBe('https://dev.example:9010/applications/app-1/app');
  });

  it('keeps the configured dev origin ahead of the current editor origin', () => {
    vi.stubEnv('VITE_APPLICATIONS_ORIGIN', 'http://runtime.example:8890');
    vi.stubEnv('VITE_APPLICATIONS_DEV_PORT', '9010');

    expect(
      buildApplicationRuntimeEntryUrl('app-1', {
        isLocalDev: true,
        currentOrigin: 'http://localhost:5173',
      }),
    ).toBe('http://runtime.example:8890/applications/app-1/app');
  });

  it('allows an explicit dev origin to override the configured origin', () => {
    vi.stubEnv('VITE_APPLICATIONS_ORIGIN', 'http://runtime.example:8890');

    expect(
      buildApplicationRuntimeEntryUrl('app-1', {
        isLocalDev: true,
        applicationsOrigin: 'http://localhost:8888',
        currentOrigin: 'http://localhost:5173',
      }),
    ).toBe('http://localhost:8888/applications/app-1/app');
  });

  it('uses the production applications path by default outside dev', () => {
    expect(buildApplicationRuntimeEntryUrl('app-1', { isLocalDev: false })).toBe(
      '/applications/app-1/app',
    );
  });

  it('uses the configured public applications base outside dev', () => {
    expect(
      buildApplicationRuntimeEntryUrl('app-1', {
        isLocalDev: false,
        applicationsPublicBase: '/locode/v2/applications/',
      }),
    ).toBe('/locode/v2/applications/app-1/app');
  });

  it('encodes the application id route segment', () => {
    expect(
      buildApplicationRuntimeEntryUrl('app/with space', {
        isLocalDev: false,
        applicationsPublicBase: '/locode/v2/applications/',
      }),
    ).toBe('/locode/v2/applications/app%2Fwith%20space/app');
  });

  it('keeps the token in the authentication fragment', () => {
    expect(
      buildApplicationRuntimeEntryUrl('app-1', {
        isLocalDev: false,
        token: 'token +/=',
      }),
    ).toBe('/applications/app-1/app#token=token+%2B%2F%3D');
  });

  it('marks an editor application preview as an explicit draft preview', () => {
    expect(
      buildApplicationRuntimeEntryUrl('app-1', {
        isLocalDev: false,
        draftPreview: true,
        token: 'token-1',
      }),
    ).toBe('/applications/app-1/app?__locodePreview=draft#token=token-1');
  });

  it('omits blank auth values', () => {
    expect(
      buildApplicationRuntimeEntryUrl('app-1', {
        isLocalDev: false,
        token: ' ',
      }),
    ).toBe('/applications/app-1/app');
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
      'http://localhost:8888/applications/app-1/swagger',
    );
  });

  it('uses the production applications path by default outside dev', () => {
    expect(buildApplicationSwaggerEntryUrl('app-1', { isLocalDev: false })).toBe(
      '/applications/app-1/swagger',
    );
  });

  it('encodes the application id route segment', () => {
    expect(
      buildApplicationSwaggerEntryUrl('app/with space', {
        isLocalDev: false,
        applicationsPublicBase: '/locode/v2/applications/',
      }),
    ).toBe('/locode/v2/applications/app%2Fwith%20space/swagger');
  });

  it('keeps the token in the authentication fragment', () => {
    expect(
      buildApplicationSwaggerEntryUrl('app-1', {
        isLocalDev: false,
        token: 'token +/=',
      }),
    ).toBe('/applications/app-1/swagger#token=token+%2B%2F%3D');
  });

  it('omits blank auth values', () => {
    expect(
      buildApplicationSwaggerEntryUrl('app-1', {
        isLocalDev: false,
        token: ' ',
      }),
    ).toBe('/applications/app-1/swagger');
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
    ).toBe('http://localhost:5173/helpdoc?id=app-1');
  });

  it('uses the relative documents path without a browser origin', () => {
    expect(
      buildApplicationDocumentsEntryUrl('app-1', {
        currentOrigin: '',
      }),
    ).toBe('/helpdoc?id=app-1');
  });

  it('uses the shell deployment base outside the browser', () => {
    vi.stubEnv('BASE_URL', 'https://assets.example/locode2/');

    expect(buildApplicationDocumentsEntryUrl('app-1', { currentOrigin: '' })).toBe(
      '/locode2/helpdoc?id=app-1',
    );
  });

  it('keeps document id in the project document query', () => {
    expect(
      buildApplicationDocumentsEntryUrl('app/with space', {
        currentOrigin: 'http://localhost:5173',
        docId: 'doc/1',
      }),
    ).toBe('http://localhost:5173/helpdoc?id=app%2Fwith+space&docId=doc%2F1');
  });

  it('returns an empty string for an empty application id', () => {
    expect(buildApplicationDocumentsEntryUrl('  ')).toBe('');
  });
});
