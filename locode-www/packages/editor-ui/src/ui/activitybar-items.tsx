import {
  BugPlay,
  Database,
  Package,
  Search,
  Settings,
  Map,
  Network,
  BookText,
  UserCog,
  Rocket,
} from 'lucide-react';
import { i18n } from '@shenbi/i18n';
import { mergeContributions, type ActivityBarItemContribution } from '@shenbi/editor-plugin-api';

export type {
  ActivityBarItemContribution,
  ActivityBarItemIconProps,
  ActivityBarSection,
} from '@shenbi/editor-plugin-api';

function createBuiltinActivityItems(): ActivityBarItemContribution[] {
  return [
    {
      id: 'sitemap',
      label: i18n.t('workbench.sitemap', { ns: 'editorUi', defaultValue: '网站地图' }),
      icon: Map,
      order: 2,
      section: 'main',
      target: { type: 'action' },
    },
    {
      id: 'workflow',
      label: i18n.t('workbench.workflow', { ns: 'editorUi', defaultValue: '流程管理' }),
      icon: Network,
      order: 6,
      section: 'main',
      target: { type: 'action' },
    },
    {
      id: 'search',
      label: i18n.t('workbench.search', { ns: 'editorUi', defaultValue: '搜索' }),
      icon: Search,
      order: 20,
      active: true,
      section: 'main',
      target: { type: 'action' },
    },
    {
      id: 'data',
      label: i18n.t('workbench.data', { ns: 'editorUi', defaultValue: '数据' }),
      icon: Database,
      order: 30,
      section: 'main',
      target: { type: 'action' },
    },
    {
      id: 'dict',
      label: i18n.t('workbench.dict', { ns: 'editorUi', defaultValue: '数据字典' }),
      icon: BookText,
      order: 32,
      section: 'main',
      target: { type: 'action' },
    },
    {
      id: 'permission',
      label: i18n.t('workbench.permission', { ns: 'editorUi', defaultValue: '权限管理' }),
      icon: UserCog,
      order: 38,
      section: 'main',
      target: { type: 'action' },
    },
    {
      id: 'debug',
      label: i18n.t('workbench.debug', { ns: 'editorUi', defaultValue: '调试' }),
      icon: BugPlay,
      order: 40,
      section: 'main',
      target: { type: 'action' },
    },
    {
      id: 'release',
      label: i18n.t('workbench.release', { ns: 'editorUi', defaultValue: '发布管理' }),
      icon: Rocket,
      order: 45,
      section: 'main',
      target: { type: 'action' },
    },
    {
      id: 'extensions',
      label: i18n.t('workbench.extensions', { ns: 'editorUi', defaultValue: '插件' }),
      icon: Package,
      order: 50,
      section: 'main',
      target: { type: 'action' },
    },
    {
      id: 'settings',
      label: i18n.t('workbench.settings', { ns: 'editorUi', defaultValue: '设置' }),
      icon: Settings,
      order: 10,
      section: 'bottom',
      target: { type: 'workbenchView', viewId: 'settings' },
    },
  ];
}

export function resolveActivityBarItems(
  extensions?: ActivityBarItemContribution[],
): ActivityBarItemContribution[] {
  return mergeContributions(createBuiltinActivityItems(), extensions);
}
