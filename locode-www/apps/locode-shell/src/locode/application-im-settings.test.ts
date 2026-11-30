import { describe, expect, it } from 'vitest';
import { mergeSettingsConfiguration } from '../../../../packages/editor-plugins/app-settings/src/settings-configuration';
import { readApplicationImConfig } from '../../../../packages/im/src/config';

describe('application settings configuration persistence', () => {
  it.each(['right-bottom', 'left-bottom', 'header'] as const)(
    'round trips %s without losing the application entry or unknown fields',
    (placement) => {
      const imSettings = { enabled: true, placement, unitAsImGroup: true };
      const original = {
        appSetUp: {
          pageCode: 'home',
          custom: { keep: 1 },
          im: { futureOption: 2 },
          futureScriptOption: 'keep',
          cssCode: 'old',
        },
      };
      const enabled = mergeSettingsConfiguration(
        original,
        { appName: 'New title' },
        { cssCode: 'new' },
        imSettings,
      );
      expect(enabled).toEqual({
        appSetUp: {
          pageCode: 'home',
          custom: { keep: 1 },
          appName: 'New title',
          futureScriptOption: 'keep',
          cssCode: 'new',
          im: { futureOption: 2, ...imSettings },
        },
      });
      expect(enabled).not.toHaveProperty('gitConfig');
      expect(readApplicationImConfig(enabled.appSetUp).enabled).toBe(true);
      const disabled = mergeSettingsConfiguration(
        enabled,
        {},
        {},
        {
          ...imSettings,
          enabled: false,
        },
      );
      expect(disabled.appSetUp.pageCode).toBe('home');
      expect(disabled.appSetUp.im).toEqual({ futureOption: 2, ...imSettings, enabled: false });
      const reread = readApplicationImConfig(JSON.stringify(disabled.appSetUp));
      const reenabled = mergeSettingsConfiguration(disabled, {}, {}, { ...reread, enabled: true });
      expect(readApplicationImConfig(reenabled.appSetUp)).toEqual(imSettings);
      expect(original.appSetUp.im).toEqual({ futureOption: 2 });
    },
  );
});
