import { describe, expect, it } from 'vitest';
import { mergeSettingsConfiguration } from '../../../../packages/editor-plugins/app-settings/src/settings-configuration';
import { readApplicationImConfig } from '../../../../packages/im/src/config';

describe('application settings configuration persistence', () => {
  it('round trips IM without losing the application entry or unknown setup/script fields', () => {
    const original = {
      appSetUp: { pageCode: 'home', custom: { keep: 1 }, im: { futureOption: 2 } },
      gitConfig: { futureScriptOption: 'keep', cssCode: 'old' },
    };
    const enabled = mergeSettingsConfiguration(
      original,
      { appName: 'New title' },
      { cssCode: 'new' },
      true,
    );
    expect(enabled).toEqual({
      appSetUp: {
        pageCode: 'home',
        custom: { keep: 1 },
        appName: 'New title',
        im: { futureOption: 2, enabled: true },
      },
      gitConfig: { futureScriptOption: 'keep', cssCode: 'new' },
    });
    expect(readApplicationImConfig(enabled.appSetUp).enabled).toBe(true);
    const disabled = mergeSettingsConfiguration(enabled, {}, {}, false);
    expect(disabled.appSetUp.pageCode).toBe('home');
    expect(disabled.appSetUp.im).toEqual({ futureOption: 2, enabled: false });
    expect(original.appSetUp.im).toEqual({ futureOption: 2 });
  });
});
