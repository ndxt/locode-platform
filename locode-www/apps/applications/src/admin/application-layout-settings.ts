export type ApplicationPageStyle = 'light' | 'side-dark' | 'dark';
export type ApplicationNavigationMode = 'side' | 'top';
export type ApplicationContentWidth = 'fluid' | 'fixed';
export type ApplicationMenuBackground =
  | 'auto'
  | '#0f172a'
  | '#020617'
  | '#1e1b4b'
  | '#172554'
  | '#0f766e'
  | '#ffffff';

export interface ApplicationLayoutSettings {
  pageStyle: ApplicationPageStyle;
  primaryColor: string;
  navigationMode: ApplicationNavigationMode;
  menuBackground: ApplicationMenuBackground;
  contentWidth: ApplicationContentWidth;
  fixedHeader: boolean;
  fixedSidebar: boolean;
}

export interface ApplicationThemeColor {
  key: string;
  label: string;
  color: string;
}

export interface ApplicationMenuBackgroundPreset {
  key: string;
  label: string;
  value: ApplicationMenuBackground;
  preview: string;
}

export const APPLICATION_LAYOUT_SETTINGS_STORAGE_KEY = 'locode:applications:layout-settings';

export const DEFAULT_APPLICATION_LAYOUT_SETTINGS: ApplicationLayoutSettings = {
  pageStyle: 'side-dark',
  primaryColor: '#2563eb',
  navigationMode: 'side',
  menuBackground: 'auto',
  contentWidth: 'fluid',
  fixedHeader: true,
  fixedSidebar: true,
};

export const APPLICATION_THEME_COLORS: ApplicationThemeColor[] = [
  { key: 'dust', label: '薄暮', color: '#f5222d' },
  { key: 'volcano', label: '火山', color: '#fa541c' },
  { key: 'sunset', label: '日暮', color: '#faad14' },
  { key: 'cyan', label: '明青', color: '#13c2c2' },
  { key: 'green', label: '极光绿', color: '#52c41a' },
  { key: 'daybreak', label: '拂晓蓝', color: '#2563eb' },
  { key: 'geekblue', label: '极客蓝', color: '#2f54eb' },
  { key: 'purple', label: '酱紫', color: '#722ed1' },
];

export const APPLICATION_MENU_BACKGROUNDS: ApplicationMenuBackgroundPreset[] = [
  {
    key: 'auto',
    label: '跟随风格',
    value: 'auto',
    preview: 'linear-gradient(90deg, #0f172a 0 50%, #ffffff 50%)',
  },
  { key: 'default-dark', label: '默认深色', value: '#0f172a', preview: '#0f172a' },
  { key: 'black', label: '墨黑', value: '#020617', preview: '#020617' },
  { key: 'indigo', label: '靛蓝', value: '#1e1b4b', preview: '#1e1b4b' },
  { key: 'blue', label: '深蓝', value: '#172554', preview: '#172554' },
  { key: 'teal', label: '青绿', value: '#0f766e', preview: '#0f766e' },
  { key: 'white', label: '亮白', value: '#ffffff', preview: '#ffffff' },
];

const PAGE_STYLES = new Set<ApplicationPageStyle>(['light', 'side-dark', 'dark']);
const NAVIGATION_MODES = new Set<ApplicationNavigationMode>(['side', 'top']);
const CONTENT_WIDTHS = new Set<ApplicationContentWidth>(['fluid', 'fixed']);
const THEME_COLORS = new Set(APPLICATION_THEME_COLORS.map((item) => item.color));
const MENU_BACKGROUNDS = new Set(APPLICATION_MENU_BACKGROUNDS.map((item) => item.value));

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

export function normalizeApplicationLayoutSettings(value: unknown): ApplicationLayoutSettings {
  if (!isRecord(value)) {
    return { ...DEFAULT_APPLICATION_LAYOUT_SETTINGS };
  }

  return {
    pageStyle: PAGE_STYLES.has(value.pageStyle as ApplicationPageStyle)
      ? (value.pageStyle as ApplicationPageStyle)
      : DEFAULT_APPLICATION_LAYOUT_SETTINGS.pageStyle,
    primaryColor: THEME_COLORS.has(value.primaryColor as string)
      ? (value.primaryColor as string)
      : DEFAULT_APPLICATION_LAYOUT_SETTINGS.primaryColor,
    navigationMode: NAVIGATION_MODES.has(value.navigationMode as ApplicationNavigationMode)
      ? (value.navigationMode as ApplicationNavigationMode)
      : DEFAULT_APPLICATION_LAYOUT_SETTINGS.navigationMode,
    menuBackground: MENU_BACKGROUNDS.has(value.menuBackground as ApplicationMenuBackground)
      ? (value.menuBackground as ApplicationMenuBackground)
      : DEFAULT_APPLICATION_LAYOUT_SETTINGS.menuBackground,
    contentWidth: CONTENT_WIDTHS.has(value.contentWidth as ApplicationContentWidth)
      ? (value.contentWidth as ApplicationContentWidth)
      : DEFAULT_APPLICATION_LAYOUT_SETTINGS.contentWidth,
    fixedHeader:
      typeof value.fixedHeader === 'boolean'
        ? value.fixedHeader
        : DEFAULT_APPLICATION_LAYOUT_SETTINGS.fixedHeader,
    fixedSidebar:
      typeof value.fixedSidebar === 'boolean'
        ? value.fixedSidebar
        : DEFAULT_APPLICATION_LAYOUT_SETTINGS.fixedSidebar,
  };
}

export function readApplicationLayoutSettings(
  storage: Storage | undefined = typeof window !== 'undefined' ? window.localStorage : undefined,
): ApplicationLayoutSettings {
  if (!storage) {
    return { ...DEFAULT_APPLICATION_LAYOUT_SETTINGS };
  }

  try {
    const storedValue = storage.getItem(APPLICATION_LAYOUT_SETTINGS_STORAGE_KEY);
    if (!storedValue) {
      return { ...DEFAULT_APPLICATION_LAYOUT_SETTINGS };
    }
    return normalizeApplicationLayoutSettings(JSON.parse(storedValue));
  } catch {
    return { ...DEFAULT_APPLICATION_LAYOUT_SETTINGS };
  }
}

export function writeApplicationLayoutSettings(
  settings: ApplicationLayoutSettings,
  storage: Storage | undefined = typeof window !== 'undefined' ? window.localStorage : undefined,
): void {
  if (!storage) {
    return;
  }

  try {
    storage.setItem(
      APPLICATION_LAYOUT_SETTINGS_STORAGE_KEY,
      JSON.stringify(normalizeApplicationLayoutSettings(settings)),
    );
  } catch {
    // Ignore storage failures; the current session can still use in-memory settings.
  }
}
