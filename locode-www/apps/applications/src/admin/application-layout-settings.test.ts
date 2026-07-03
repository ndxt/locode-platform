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
    expect(readApplicationLayoutSettings()).toEqual({
      ...DEFAULT_APPLICATION_LAYOUT_SETTINGS,
      menuBackground: 'auto',
    });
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
        menuBackground: '#123456',
        contentWidth: 'wide',
        fixedHeader: false,
        fixedSidebar: 'yes',
      }),
    );

    expect(readApplicationLayoutSettings()).toEqual({
      ...DEFAULT_APPLICATION_LAYOUT_SETTINGS,
      primaryColor: '#f5222d',
      navigationMode: 'top',
      menuBackground: 'auto',
      fixedHeader: false,
    });
  });

  it('migrates legacy menu background values to the refreshed presets', () => {
    window.localStorage.setItem(
      APPLICATION_LAYOUT_SETTINGS_STORAGE_KEY,
      JSON.stringify({
        ...DEFAULT_APPLICATION_LAYOUT_SETTINGS,
        menuBackground: '#020617',
      }),
    );

    expect(readApplicationLayoutSettings()).toEqual({
      ...DEFAULT_APPLICATION_LAYOUT_SETTINGS,
      menuBackground: '#0f172a',
    });

    window.localStorage.setItem(
      APPLICATION_LAYOUT_SETTINGS_STORAGE_KEY,
      JSON.stringify({
        ...DEFAULT_APPLICATION_LAYOUT_SETTINGS,
        menuBackground: '#1e1b4b',
      }),
    );

    expect(readApplicationLayoutSettings()).toEqual({
      ...DEFAULT_APPLICATION_LAYOUT_SETTINGS,
      menuBackground: '#312e81',
    });

    window.localStorage.setItem(
      APPLICATION_LAYOUT_SETTINGS_STORAGE_KEY,
      JSON.stringify({
        ...DEFAULT_APPLICATION_LAYOUT_SETTINGS,
        menuBackground: '#172554',
      }),
    );

    expect(readApplicationLayoutSettings()).toEqual({
      ...DEFAULT_APPLICATION_LAYOUT_SETTINGS,
      menuBackground: '#0f172a',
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

    writeApplicationLayoutSettings(nextSettings);

    expect(
      JSON.parse(window.localStorage.getItem(APPLICATION_LAYOUT_SETTINGS_STORAGE_KEY) ?? ''),
    ).toEqual({
      pageStyle: 'dark',
      primaryColor: '#13c2c2',
      navigationMode: 'top',
      menuBackground: '#7f1d1d',
      contentWidth: 'fixed',
      fixedHeader: false,
      fixedSidebar: false,
    });
  });
});
