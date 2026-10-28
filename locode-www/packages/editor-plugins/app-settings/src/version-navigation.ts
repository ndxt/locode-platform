import { Download, GitCommitHorizontal, Tag, Upload } from 'lucide-react';
import { i18n } from './i18n';

export type VersionSection = 'git' | 'releases' | 'export' | 'import';

export const VERSION_NAVIGATION_ITEMS = [
  {
    id: 'git',
    icon: GitCommitHorizontal,
    get label() {
      return i18n.t('git.save', { ns: 'pluginAppSettings' });
    },
    get description() {
      return i18n.t('version.navigation.git', { ns: 'pluginAppSettings' });
    },
  },
  {
    id: 'releases',
    icon: Tag,
    get label() {
      return i18n.t('release.publish', { ns: 'pluginAppSettings' });
    },
    get description() {
      return i18n.t('version.navigation.releases', { ns: 'pluginAppSettings' });
    },
  },
  {
    id: 'export',
    icon: Download,
    get label() {
      return i18n.t('package.exportContent', { ns: 'pluginAppSettings' });
    },
    get description() {
      return i18n.t('version.navigation.export', { ns: 'pluginAppSettings' });
    },
  },
  {
    id: 'import',
    icon: Upload,
    get label() {
      return i18n.t('package.import', { ns: 'pluginAppSettings' });
    },
    get description() {
      return i18n.t('version.navigation.import', { ns: 'pluginAppSettings' });
    },
  },
] satisfies { id: VersionSection; icon: typeof Tag; label: string; description: string }[];

// Shared only by the sidebar and its single workbench instance; no operation data is stored here.
export function createVersionNavigation() {
  let section: VersionSection = 'git';
  const listeners = new Set<() => void>();
  return {
    getSnapshot: () => section,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    select: (next: VersionSection) => {
      if (next === section) return;
      section = next;
      listeners.forEach((listener) => listener());
    },
  };
}

export type VersionNavigation = ReturnType<typeof createVersionNavigation>;
