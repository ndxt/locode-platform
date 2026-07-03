export type ApplicationPageStyle = 'light' | 'side-dark' | 'dark';
export type ApplicationNavigationMode = 'side' | 'top';
export type ApplicationContentWidth = 'fluid' | 'fixed';

export interface ApplicationLayoutSettings {
  pageStyle: ApplicationPageStyle;
  primaryColor: string;
  navigationMode: ApplicationNavigationMode;
  contentWidth: ApplicationContentWidth;
  fixedHeader: boolean;
  fixedSidebar: boolean;
}

export interface ApplicationThemeColor {
  key: string;
  label: string;
  color: string;
}

export const APPLICATION_LAYOUT_SETTINGS_STORAGE_KEY = 'locode:applications:layout-settings';

export const DEFAULT_APPLICATION_LAYOUT_SETTINGS: ApplicationLayoutSettings = {
  pageStyle: 'side-dark',
  primaryColor: '#2563eb',
  navigationMode: 'side',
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

const PAGE_STYLES = new Set<ApplicationPageStyle>(['light', 'side-dark', 'dark']);
const NAVIGATION_MODES = new Set<ApplicationNavigationMode>(['side', 'top']);
const CONTENT_WIDTHS = new Set<ApplicationContentWidth>(['fluid', 'fixed']);
const THEME_COLORS = new Set(APPLICATION_THEME_COLORS.map((item) => item.color));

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
