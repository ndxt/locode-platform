import { beforeEach, describe, expect, it } from 'vitest';
import {
  applicationLayoutSettingsKey,
  DEFAULT_APPLICATION_LAYOUT_SETTINGS,
  readApplicationLayoutSettings,
  writeApplicationLayoutSettings,
} from './application-layout-settings';

const storageKey = applicationLayoutSettingsKey('tenant-a', 'user', 'app-a');

describe('application layout settings', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('returns the default settings when storage is empty', () => {
    expect(readApplicationLayoutSettings(storageKey)).toEqual({
      ...DEFAULT_APPLICATION_LAYOUT_SETTINGS,
      menuBackground: 'auto',
    });
  });

  it('falls back to defaults when stored JSON is invalid', () => {
    window.localStorage.setItem(storageKey, '{broken');

    expect(readApplicationLayoutSettings(storageKey)).toEqual(DEFAULT_APPLICATION_LAYOUT_SETTINGS);
  });

  it('ignores invalid enum and primitive values while keeping valid settings', () => {
    window.localStorage.setItem(
      storageKey,
      JSON.stringify({
        pageStyle: 'neon',
        primaryColor: '#f5222d',
        navigationMode: 'top',
        menuBackground: '#123456',
        contentWidth: 'wide',
        fixedHeader: false,
        fixedSidebar: 'yes',
      }),
    );

    expect(readApplicationLayoutSettings(storageKey)).toEqual({
      ...DEFAULT_APPLICATION_LAYOUT_SETTINGS,
      primaryColor: '#f5222d',
      navigationMode: 'top',
      menuBackground: 'auto',
      fixedHeader: false,
    });
  });

  it('persists updated settings', () => {
    const nextSettings: typeof DEFAULT_APPLICATION_LAYOUT_SETTINGS = {
      ...DEFAULT_APPLICATION_LAYOUT_SETTINGS,
      pageStyle: 'dark',
      primaryColor: '#13c2c2',
      navigationMode: 'top',
      menuBackground: '#7f1d1d',
      contentWidth: 'fixed',
      fixedHeader: false,
      fixedSidebar: false,
    };

    writeApplicationLayoutSettings(storageKey, nextSettings);

    expect(JSON.parse(window.localStorage.getItem(storageKey) ?? '')).toEqual({
      pageStyle: 'dark',
      primaryColor: '#13c2c2',
      navigationMode: 'top',
      menuBackground: '#7f1d1d',
      contentWidth: 'fixed',
      fixedHeader: false,
      fixedSidebar: false,
    });
  });

  it('keeps settings separate for each account, application and tenant and ignores unowned settings', () => {
    const oldKey = 'locode:applications:layout-settings';
    const changed = { ...DEFAULT_APPLICATION_LAYOUT_SETTINGS, pageStyle: 'dark' as const };
    window.localStorage.setItem(oldKey, JSON.stringify(changed));
    expect(readApplicationLayoutSettings(storageKey)).toEqual(DEFAULT_APPLICATION_LAYOUT_SETTINGS);
    writeApplicationLayoutSettings(storageKey, changed);
    for (const foreign of [
      applicationLayoutSettingsKey('tenant-a', 'user', 'app-b'),
      applicationLayoutSettingsKey('tenant-b', 'user', 'app-a'),
      applicationLayoutSettingsKey('tenant-a', 'another', 'app-a'),
      undefined,
    ]) {
      expect(readApplicationLayoutSettings(foreign)).toEqual(DEFAULT_APPLICATION_LAYOUT_SETTINGS);
    }
    writeApplicationLayoutSettings(undefined, changed);
    expect(window.localStorage.length).toBe(2);
    expect(readApplicationLayoutSettings(storageKey)).toEqual(changed);
  });
});
