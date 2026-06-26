import { useEffect, useState } from 'react';
import type { VditorTheme } from './types';

const LIGHT_THEME_CLASSES = ['theme-light', 'theme-webstorm-light'];
const DARK_THEME_CLASSES = ['theme-dark', 'theme-cursor', 'theme-webstorm-dark'];

function isDarkColor(value: string): boolean | undefined {
  const color = value.trim();
  const hexMatch = color.match(/^#([\da-f]{3}|[\da-f]{6})$/i);

  if (!hexMatch) {
    return undefined;
  }

  const hex = hexMatch[1] ?? '';
  const normalizedHex =
    hex.length === 3
      ? hex
          .split('')
          .map((digit) => digit + digit)
          .join('')
      : hex;
  const red = Number.parseInt(normalizedHex.slice(0, 2), 16);
  const green = Number.parseInt(normalizedHex.slice(2, 4), 16);
  const blue = Number.parseInt(normalizedHex.slice(4, 6), 16);
  const luminance = (red * 299 + green * 587 + blue * 114) / 1000;

  return luminance < 128;
}

function getAutoVditorTheme(): VditorTheme {
  if (typeof document === 'undefined') {
    return 'classic';
  }

  const classList = document.documentElement.classList;

  if (LIGHT_THEME_CLASSES.some((className) => classList.contains(className))) {
    return 'classic';
  }

  if (DARK_THEME_CLASSES.some((className) => classList.contains(className))) {
    return 'dark';
  }

  const rootStyles = window.getComputedStyle(document.documentElement);
  const isDarkPanel = isDarkColor(rootStyles.getPropertyValue('--bg-panel'));

  if (isDarkPanel !== undefined) {
    return isDarkPanel ? 'dark' : 'classic';
  }

  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'classic';
}

export function useVditorTheme(theme?: VditorTheme): VditorTheme {
  const [resolvedTheme, setResolvedTheme] = useState(() => theme ?? getAutoVditorTheme());

  useEffect(() => {
    if (theme) {
      setResolvedTheme(theme);
      return undefined;
    }

    const updateTheme = () => setResolvedTheme(getAutoVditorTheme());

    updateTheme();

    const observer = new MutationObserver(updateTheme);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class', 'style'],
    });

    const mediaQuery = window.matchMedia?.('(prefers-color-scheme: dark)');
    mediaQuery?.addEventListener('change', updateTheme);

    return () => {
      observer.disconnect();
      mediaQuery?.removeEventListener('change', updateTheme);
    };
  }, [theme]);

  return resolvedTheme;
}
