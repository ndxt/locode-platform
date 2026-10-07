import type { VditorTheme } from './types';

export function getVditorContentTheme(theme: VditorTheme): 'light' | 'dark' {
  return theme === 'dark' ? 'dark' : 'light';
}
