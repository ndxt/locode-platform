import { describe, expect, it } from 'vitest';
import { defaultShellSettings, parseShellSettings, resolveEntryPageId } from './settings';

describe('parseShellSettings', () => {
  it('keeps the origin and path and drops a token query', () => {
    expect(
      parseShellSettings({
        apiBaseUrl: 'http://10.0.2.2:8080/apis/?token=top-secret-token#session',
        h5BaseUrl: 'https://h5.example/runtime/',
        applicationId: ' app-1 ',
      }),
    ).toEqual({
      ok: true,
      settings: {
        apiBaseUrl: 'http://10.0.2.2:8080/apis',
        h5BaseUrl: 'https://h5.example/runtime',
        applicationId: 'app-1',
      },
    });
  });

  it('accepts the emulator defaults', () => {
    expect(parseShellSettings(defaultShellSettings)).toEqual({
      ok: true,
      settings: defaultShellSettings,
    });
  });

  it('opens the default draft page when this application has no stored entry page', () => {
    expect(
      resolveEntryPageId({
        apiBaseUrl: defaultShellSettings.apiBaseUrl,
        h5BaseUrl: defaultShellSettings.h5BaseUrl,
        applicationId: defaultShellSettings.applicationId,
      }),
    ).toBe('b47297c03c5fccc96f7f39babff17790');
    expect(
      resolveEntryPageId({
        apiBaseUrl: 'http://10.0.2.2:8080/apis',
        h5BaseUrl: 'http://10.0.2.2:8890/applications',
        applicationId: 'another-app',
      }),
    ).toBe('');
  });

  it('rejects addresses that are not http or https', () => {
    expect(
      parseShellSettings({
        apiBaseUrl: 'ftp://10.0.2.2/apis',
        h5BaseUrl: 'https://h5.example',
        applicationId: 'app-1',
      }),
    ).toEqual({ ok: false, key: 'apiBaseUrlInvalid' });
  });
});
