import { defineEditorPlugin } from '@shenbi/editor-plugin-api';
import { BookText, Braces, KeyRound, ListChecks } from 'lucide-react';
import { DictionarySidebarPanel } from './components/DictionarySidebarPanel';
import { DictionaryPlaceholderView } from './components/DictionaryPlaceholderView';
import './styles/dictionary.css';

export const dictionaryPlugin = defineEditorPlugin({
  id: 'dictionary',
  name: 'Dictionary Center',
  version: '0.1.0',
  contributes: {
    activityBarItems: [
      {
        id: 'dict',
        order: 32,
        label: '数据字典',
        icon: BookText,
        section: 'main',
        target: { type: 'panel', panelId: 'dictionary' },
      },
    ],
    primaryPanels: [
      {
        id: 'dictionary',
        label: '数据字典',
        render: (context) => <DictionarySidebarPanel context={context} />,
      },
    ],
    workbenchViews: [
      {
        id: 'dictionary.dict',
        order: 10,
        label: '数据字典',
        icon: BookText,
        render: () => (
          <DictionaryPlaceholderView
            title="数据字典"
            description="字典分类、字典项和显示文本将在这里维护。"
            icon={BookText}
          />
        ),
      },
      {
        id: 'dictionary.validation',
        order: 20,
        label: '校验规则',
        icon: ListChecks,
        render: () => (
          <DictionaryPlaceholderView
            title="校验规则"
            description="字段格式、必填规则和业务校验将在这里维护。"
            icon={ListChecks}
          />
        ),
      },
      {
        id: 'dictionary.permissionExpression',
        order: 30,
        label: '权限表达式',
        icon: KeyRound,
        render: () => (
          <DictionaryPlaceholderView
            title="权限表达式"
            description="权限判断表达式和访问控制片段将在这里维护。"
            icon={KeyRound}
          />
        ),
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
