import { dictionaryText } from './i18n';
import { defineEditorPlugin } from '@shenbi/editor-plugin-api';
import { BookText, FileTerminal, ListChecks, Database } from 'lucide-react';
import { DictionarySidebarPanel } from './components/DictionarySidebarPanel';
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
        get label() {
          return dictionaryText('configurationAndManagement');
        },
        icon: BookText,
        section: 'main',
        target: { type: 'panel', panelId: 'dictionary' },
        relatedViewIds: [
          'dictionary.resources',
          'permission.menu',
          'permission.role',
          'permission.grant',
          'dictionary.dict',
          'dictionary.validation',
          'dictionary.permissionExpression',
        ],
      },
    ],
    primaryPanels: [
      {
        id: 'dictionary',
        get label() {
          return dictionaryText('configurationAndManagement');
        },
        render: (context) => <DictionarySidebarPanel context={context} />,
      },
    ],
    workbenchViews: [
      {
        id: 'dictionary.resources',
        consolePolicy: 'disabled',
        useViewLabelForTab: true,
        order: 0,
        get label() {
          return dictionaryText('dataAndResources');
        },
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
        consolePolicy: 'disabled',
        getTabLabel: (tab) =>
          !tab.params?.platformTitle &&
          typeof tab.params?.catalogCode === 'string' &&
          tab.params.catalogCode.trim()
            ? tab.fileName
            : dictionaryText('dictionary'),
        order: 10,
        get label() {
          return dictionaryText('dictionary');
        },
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
        consolePolicy: 'disabled',
        useViewLabelForTab: true,
        order: 20,
        get label() {
          return dictionaryText('validationRule');
        },
        icon: ListChecks,
        render: (context) => <ValidationRulesView pluginContext={context} />,
      },
      {
        id: 'dictionary.permissionExpression',
        consolePolicy: 'disabled',
        useViewLabelForTab: true,
        order: 30,
        get label() {
          return dictionaryText('permissionExpression');
        },
        icon: FileTerminal,
        render: (context) => <PermissionExpressionsView pluginContext={context} />,
      },
    ],
  },
});

export function createDictionaryPlugin() {
  return dictionaryPlugin;
}
