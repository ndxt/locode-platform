import { beforeEach, describe, expect, it } from 'vitest';
import {
  APPLICATION_LAYOUT_SETTINGS_STORAGE_KEY,
  DEFAULT_APPLICATION_LAYOUT_SETTINGS,
  readApplicationLayoutSettings,
  writeApplicationLayoutSettings,
} from './application-layout-settings';

describe('application layout settings', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('returns the default settings when storage is empty', () => {
    expect(readApplicationLayoutSettings()).toEqual(DEFAULT_APPLICATION_LAYOUT_SETTINGS);
  });

  it('falls back to defaults when stored JSON is invalid', () => {
    window.localStorage.setItem(APPLICATION_LAYOUT_SETTINGS_STORAGE_KEY, '{broken');

    expect(readApplicationLayoutSettings()).toEqual(DEFAULT_APPLICATION_LAYOUT_SETTINGS);
  });

  it('ignores invalid enum and primitive values while keeping valid settings', () => {
    window.localStorage.setItem(
      APPLICATION_LAYOUT_SETTINGS_STORAGE_KEY,
      JSON.stringify({
        pageStyle: 'neon',
        primaryColor: '#f5222d',
        navigationMode: 'top',
        contentWidth: 'wide',
        fixedHeader: false,
        fixedSidebar: 'yes',
      }),
    );

    expect(readApplicationLayoutSettings()).toEqual({
      ...DEFAULT_APPLICATION_LAYOUT_SETTINGS,
      primaryColor: '#f5222d',
      navigationMode: 'top',
      fixedHeader: false,
    });
  });

  it('persists updated settings', () => {
    writeApplicationLayoutSettings({
      ...DEFAULT_APPLICATION_LAYOUT_SETTINGS,
      pageStyle: 'dark',
      primaryColor: '#13c2c2',
      navigationMode: 'top',
      contentWidth: 'fixed',
      fixedHeader: false,
      fixedSidebar: false,
    });

    expect(
      JSON.parse(window.localStorage.getItem(APPLICATION_LAYOUT_SETTINGS_STORAGE_KEY) ?? ''),
    ).toEqual({
      pageStyle: 'dark',
      primaryColor: '#13c2c2',
      navigationMode: 'top',
      contentWidth: 'fixed',
      fixedHeader: false,
      fixedSidebar: false,
    });
  });
});
