import { useEffect, useMemo, useState } from 'react';
import { theme as antdTheme } from 'antd';

type WorkbenchThemeMode = 'light' | 'dark' | 'cursor' | 'webstorm-dark';

const WORKBENCH_ANTD_TOKENS: Record<
  WorkbenchThemeMode,
  {
    colorPrimary: string;
    colorBgBase: string;
    colorBgContainer: string;
    colorBgElevated: string;
    colorBorder: string;
    colorText: string;
    colorTextSecondary: string;
    colorTextTertiary: string;
  }
> = {
  light: {
    colorPrimary: '#2563eb',
    colorBgBase: '#ffffff',
    colorBgContainer: '#ffffff',
    colorBgElevated: '#ffffff',
    colorBorder: '#e2e8f0',
    colorText: '#0f172a',
    colorTextSecondary: '#64748b',
    colorTextTertiary: '#94a3b8',
  },
  dark: {
    colorPrimary: '#3b82f6',
    colorBgBase: '#09090b',
    colorBgContainer: '#09090b',
    colorBgElevated: '#111113',
    colorBorder: '#27272a',
    colorText: '#f4f4f5',
    colorTextSecondary: '#a1a1aa',
    colorTextTertiary: '#71717a',
  },
  cursor: {
    colorPrimary: '#3b82f6',
    colorBgBase: '#121214',
    colorBgContainer: '#1e1e24',
    colorBgElevated: '#1e1e24',
    colorBorder: '#2b2d31',
    colorText: '#e4e4e7',
    colorTextSecondary: '#8b8f98',
    colorTextTertiary: '#52525b',
  },
  'webstorm-dark': {
    colorPrimary: '#3574f0',
    colorBgBase: '#1e1f22',
    colorBgContainer: '#2b2d30',
    colorBgElevated: '#2b2d30',
    colorBorder: '#393b40',
    colorText: '#dfe1e5',
    colorTextSecondary: '#868a91',
    colorTextTertiary: '#5c5e63',
  },
};

function resolveWorkbenchThemeMode(): WorkbenchThemeMode {
  if (typeof document === 'undefined') {
    return 'dark';
  }

  const rootClassList = document.documentElement.classList;
  if (rootClassList.contains('theme-light')) {
    return 'light';
  }
  if (rootClassList.contains('theme-cursor')) {
    return 'cursor';
  }
  if (rootClassList.contains('theme-webstorm-dark')) {
    return 'webstorm-dark';
  }
  return 'dark';
}

function isDarkWorkbenchTheme(mode: WorkbenchThemeMode): boolean {
  return mode !== 'light';
}

export function useWorkbenchAntdTheme() {
  const [mode, setMode] = useState(resolveWorkbenchThemeMode);

  useEffect(() => {
    if (typeof document === 'undefined' || typeof MutationObserver === 'undefined') {
      return;
    }

    const root = document.documentElement;
    const observer = new MutationObserver(() => {
      setMode(resolveWorkbenchThemeMode());
    });

    observer.observe(root, { attributeFilter: ['class'] });
    setMode(resolveWorkbenchThemeMode());

    return () => observer.disconnect();
  }, []);

  return useMemo(() => {
    const tokens = WORKBENCH_ANTD_TOKENS[mode];
    return {
      algorithm: isDarkWorkbenchTheme(mode) ? antdTheme.darkAlgorithm : antdTheme.defaultAlgorithm,
      token: {
        ...tokens,
        colorBorderSecondary: tokens.colorBorder,
        colorTextQuaternary: tokens.colorTextTertiary,
        borderRadius: 8,
      },
    };
  }, [mode]);
}
