import { Download, GitCommitHorizontal, Tag, Upload } from 'lucide-react';
import { i18n } from './i18n';

export const PROJECT_KNOWLEDGE_VIEW_ID = 'project-version.knowledge';

export type VersionSection = 'git' | 'releases' | 'export' | 'import';

export const VERSION_NAVIGATION_ITEMS = [
  {
    id: 'git',
    viewId: 'project-version.git',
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
    viewId: 'project-version.releases',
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
    viewId: 'project-version.export',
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
    viewId: 'project-version.import',
    icon: Upload,
    get label() {
      return i18n.t('package.import', { ns: 'pluginAppSettings' });
    },
    get description() {
      return i18n.t('version.navigation.import', { ns: 'pluginAppSettings' });
    },
  },
] satisfies {
  id: VersionSection;
  viewId: string;
  icon: typeof Tag;
  label: string;
  description: string;
}[];
