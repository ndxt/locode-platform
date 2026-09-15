import { defineEditorPlugin } from '@shenbi/editor-plugin-api';
import { BookText, Braces, FileTerminal, ListChecks, Database } from 'lucide-react';
import { DictionarySidebarPanel } from './components/DictionarySidebarPanel';
import { DictionaryPlaceholderView } from './components/DictionaryPlaceholderView';
import { ProjectResourcesView } from './components/ProjectResourcesView';
import {
  DictionaryManagementView,
  PermissionExpressionsView,
  ValidationRulesView,
} from './components/ResourceManagementView';
import './style.css';

const dictionaryPlugin = defineEditorPlugin({
  id: 'dictionary',
  name: 'Dictionary Center',
  version: '0.1.0',
  contributes: {
    activityBarItems: [
      {
        id: 'dict',
        order: 60,
        label: '配置与管理',
        icon: BookText,
        section: 'main',
        target: { type: 'panel', panelId: 'dictionary' },
        relatedFileTypes: ['dict', 'db', 'menu'],
        relatedViewIds: [
          'dictionary.resources',
          'permission.menu',
          'permission.role',
          'permission.grant',
          'dictionary.dict',
          'dictionary.validation',
          'dictionary.permissionExpression',
          'dictionary.constant',
        ],
      },
    ],
    primaryPanels: [
      {
        id: 'dictionary',
        label: '配置与管理',
        render: (context) => <DictionarySidebarPanel context={context} />,
      },
    ],
    workbenchViews: [
      {
        id: 'dictionary.resources',
        order: 0,
        label: '数据与资源',
        icon: Database,
        render: (context) => (
          <ProjectResourcesView
            key={`${context.backend?.topUnit}:${context.backend?.applicationId}`}
            context={context}
          />
        ),
      },
      {
        id: 'dictionary.dict',
        order: 10,
        label: '数据字典',
        icon: BookText,
        render: (context, tab) => (
          <DictionaryManagementView
            pluginContext={context}
            refreshKey={
              typeof tab.params?.refreshKey === 'string' ||
              typeof tab.params?.refreshKey === 'number'
                ? tab.params.refreshKey
                : undefined
            }
            catalogCode={
              typeof tab.params?.catalogCode === 'string'
                ? tab.params.catalogCode.trim() || undefined
                : undefined
            }
          />
        ),
      },
      {
        id: 'dictionary.validation',
        order: 20,
        label: '校验规则',
        icon: ListChecks,
        render: (context) => <ValidationRulesView pluginContext={context} />,
      },
      {
        id: 'dictionary.permissionExpression',
        order: 30,
        label: '权限表达式',
        icon: FileTerminal,
        render: (context) => <PermissionExpressionsView pluginContext={context} />,
      },
      {
        id: 'dictionary.constant',
        order: 40,
        label: '常量',
        icon: Braces,
        render: () => (
          <DictionaryPlaceholderView
            title="常量"
            description="系统常量、运行参数和固定配置将在这里维护。"
            icon={Braces}
          />
        ),
      },
    ],
  },
});

export function createDictionaryPlugin() {
  return dictionaryPlugin;
}
