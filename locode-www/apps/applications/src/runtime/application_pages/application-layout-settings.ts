import { applicationsText } from '../../i18n';
export type ApplicationPageStyle = 'light' | 'side-dark' | 'dark';
export type ApplicationNavigationMode = 'side' | 'top';
export type ApplicationContentWidth = 'fluid' | 'fixed';
export type ApplicationMenuBackground =
  | 'auto'
  | '#0f172a'
  | '#374151'
  | '#312e81'
  | '#0f766e'
  | '#7f1d1d'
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
  {
    key: 'dust',
    get label() {
      return applicationsText('dustRed');
    },
    color: '#f5222d',
  },
  {
    key: 'volcano',
    get label() {
      return applicationsText('volcano');
    },
    color: '#fa541c',
  },
  {
    key: 'sunset',
    get label() {
      return applicationsText('sunsetOrange');
    },
    color: '#faad14',
  },
  {
    key: 'cyan',
    get label() {
      return applicationsText('cyan');
    },
    color: '#13c2c2',
  },
  {
    key: 'green',
    get label() {
      return applicationsText('polarGreen');
    },
    color: '#52c41a',
  },
  {
    key: 'daybreak',
    get label() {
      return applicationsText('daybreakBlue');
    },
    color: '#2563eb',
  },
  {
    key: 'geekblue',
    get label() {
      return applicationsText('geekBlue');
    },
    color: '#2f54eb',
  },
  {
    key: 'purple',
    get label() {
      return applicationsText('purple');
    },
    color: '#722ed1',
  },
];

export const APPLICATION_MENU_BACKGROUNDS: ApplicationMenuBackgroundPreset[] = [
  {
    key: 'auto',
    get label() {
      return applicationsText('followPageStyle');
    },
    value: 'auto',
    preview: 'linear-gradient(90deg, #0f172a 0 50%, #ffffff 50%)',
  },
  {
    key: 'classic-blue',
    get label() {
      return applicationsText('classicNavy');
    },
    value: '#0f172a',
    preview: '#0f172a',
  },
  {
    key: 'graphite',
    get label() {
      return applicationsText('graphite');
    },
    value: '#374151',
    preview: '#374151',
  },
  {
    key: 'indigo-purple',
    get label() {
      return applicationsText('indigo');
    },
    value: '#312e81',
    preview: '#312e81',
  },
  {
    key: 'teal',
    get label() {
      return applicationsText('teal');
    },
    value: '#0f766e',
    preview: '#0f766e',
  },
  {
    key: 'wine',
    get label() {
      return applicationsText('burgundy');
    },
    value: '#7f1d1d',
    preview: '#7f1d1d',
  },
  {
    key: 'white',
    get label() {
      return applicationsText('white');
    },
    value: '#ffffff',
    preview: '#ffffff',
  },
];

const PAGE_STYLES = new Set<ApplicationPageStyle>(['light', 'side-dark', 'dark']);
const NAVIGATION_MODES = new Set<ApplicationNavigationMode>(['side', 'top']);
const CONTENT_WIDTHS = new Set<ApplicationContentWidth>(['fluid', 'fixed']);
const THEME_COLORS = new Set(APPLICATION_THEME_COLORS.map((item) => item.color));
const MENU_BACKGROUNDS = new Set(APPLICATION_MENU_BACKGROUNDS.map((item) => item.value));
const LEGACY_MENU_BACKGROUND_MAP: Record<string, ApplicationMenuBackground> = {
  '#020617': '#0f172a',
  '#1e1b4b': '#312e81',
  '#172554': '#0f172a',
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function normalizeMenuBackground(value: unknown): ApplicationMenuBackground {
  if (MENU_BACKGROUNDS.has(value as ApplicationMenuBackground)) {
    return value as ApplicationMenuBackground;
  }
  if (typeof value === 'string' && value in LEGACY_MENU_BACKGROUND_MAP) {
    return LEGACY_MENU_BACKGROUND_MAP[value] ?? DEFAULT_APPLICATION_LAYOUT_SETTINGS.menuBackground;
  }
  return DEFAULT_APPLICATION_LAYOUT_SETTINGS.menuBackground;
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
    menuBackground: normalizeMenuBackground(value.menuBackground),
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
