import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getPluginCommandAccess, type SidebarTabRenderContext } from '@shenbi/editor-plugin-api';
import { DatabaseSidebarPanel } from '@shenbi/editor-plugin-database-er';
import { BookA, Braces, FileTerminal, ListChecks } from 'lucide-react';
import type { DictionaryViewId } from '../types';

interface DictionarySidebarPanelProps {
  context: SidebarTabRenderContext;
}

interface DictionaryNavigationItem {
  id: DictionaryViewId;
  label: string;
  description: string;
  icon: typeof BookA;
}

const NAVIGATION_ITEMS: DictionaryNavigationItem[] = [
  {
    id: 'dictionary.dict',
    label: '数据字典',
    description: '业务枚举、字段值和显示文本',
    icon: BookA,
  },
  {
    id: 'dictionary.validation',
    label: '校验规则',
    description: '字段规则、格式和有效性约束',
    icon: ListChecks,
  },
  {
    id: 'dictionary.permissionExpression',
    label: '权限表达式',
    description: '权限判断和访问控制表达式',
    icon: FileTerminal,
  },
  {
    id: 'dictionary.constant',
    label: '常量',
    description: '系统常量和运行参数',
    icon: Braces,
  },
];

const VIEW_LABELS: Record<DictionaryViewId, string> = {
  'dictionary.dict': '数据字典',
  'dictionary.validation': '校验规则',
  'dictionary.permissionExpression': '权限表达式',
  'dictionary.constant': '常量',
};

export function DictionarySidebarPanel({ context }: DictionarySidebarPanelProps) {
  const pluginContext = context.environment.pluginContext;
  const commandAccess = useMemo(
    () => (pluginContext ? getPluginCommandAccess(pluginContext) : undefined),
    [pluginContext],
  );
  const [activeViewId, setActiveViewId] = useState<DictionaryViewId>('dictionary.dict');
  const openedDefaultRef = useRef(false);

  const openView = useCallback(
    (viewId: DictionaryViewId) => {
      setActiveViewId(viewId);
      void commandAccess?.execute('workbench.openView', {
        viewId,
        label: VIEW_LABELS[viewId],
      });
    },
    [commandAccess],
  );

  useEffect(() => {
    if (openedDefaultRef.current || !commandAccess?.canExecute()) {
      return;
    }
    openedDefaultRef.current = true;
    void commandAccess.execute('workbench.openView', {
      viewId: 'dictionary.dict',
      label: VIEW_LABELS['dictionary.dict'],
    });
  }, [commandAccess]);

  return (
    <div className="dictionary-sidebar">
      <div className="dictionary-sidebar__brand">
        <div className="dictionary-sidebar__brand-icon">
          <BookA size={18} />
        </div>
        <div>
          <div className="dictionary-sidebar__brand-title">数据与资源</div>
          <div className="dictionary-sidebar__brand-subtitle">基础数据、规则与数据库资源</div>
        </div>
      </div>

      <nav className="dictionary-sidebar__nav" aria-label="数据与资源">
        {NAVIGATION_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeViewId === item.id;
          return (
            <button
              key={item.id}
              type="button"
              className={`dictionary-sidebar__nav-item ${
                isActive ? 'dictionary-sidebar__nav-item--active' : ''
              }`}
              onClick={() => openView(item.id)}
            >
              <span className="dictionary-sidebar__nav-icon">
                <Icon size={15} />
              </span>
              <span className="dictionary-sidebar__nav-copy">
                <span className="dictionary-sidebar__nav-label">{item.label}</span>
                <span className="dictionary-sidebar__nav-description">{item.description}</span>
              </span>
            </button>
          );
        })}
      </nav>

      <section className="dictionary-sidebar__database" aria-label="数据库">
        <DatabaseSidebarPanel context={context} />
      </section>
    </div>
  );
}
