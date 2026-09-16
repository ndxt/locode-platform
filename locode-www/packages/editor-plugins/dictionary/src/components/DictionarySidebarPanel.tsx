import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getPluginCommandAccess, type SidebarTabRenderContext } from '@shenbi/editor-plugin-api';
import {
  BookA,
  Braces,
  FileTerminal,
  ListChecks,
  Database,
  Menu,
  SquareCheck,
  UserCog,
} from 'lucide-react';
import type { DictionaryViewId } from '../types';

interface DictionarySidebarPanelProps {
  context: SidebarTabRenderContext;
}

type ConfigurationViewId =
  | DictionaryViewId
  | 'permission.menu'
  | 'permission.role'
  | 'permission.grant';

interface DictionaryNavigationItem {
  id: ConfigurationViewId;
  label: string;
  description: string;
  icon: typeof BookA;
}

const NAVIGATION_ITEMS: DictionaryNavigationItem[] = [
  { id: 'dictionary.resources', label: '数据与资源', description: '项目资源配置', icon: Database },
  {
    id: 'permission.menu',
    label: '业务模块',
    description: '业务页面、上下文与数据范围',
    icon: Menu,
  },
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
  { id: 'permission.role', label: '角色管理', description: '角色授权与成员范围', icon: UserCog },
  {
    id: 'permission.grant',
    label: '权限管理',
    description: '角色与业务、接口授权矩阵',
    icon: SquareCheck,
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

export function DictionarySidebarPanel({ context }: DictionarySidebarPanelProps) {
  const pluginContext = context.environment.pluginContext;
  const commandAccess = useMemo(
    () => (pluginContext ? getPluginCommandAccess(pluginContext) : undefined),
    [pluginContext],
  );
  const [activeViewId, setActiveViewId] = useState<ConfigurationViewId>('dictionary.resources');
  const openedDefaultRef = useRef(false);
  const currentViewId = NAVIGATION_ITEMS.find((item) => item.id === context.file?.type)?.id;
  useEffect(() => {
    if (currentViewId) setActiveViewId(currentViewId);
  }, [currentViewId]);

  const openView = useCallback(
    (viewId: ConfigurationViewId) => {
      setActiveViewId(viewId);
      void commandAccess?.execute('workbench.openView', {
        viewId,
        label: NAVIGATION_ITEMS.find((item) => item.id === viewId)?.label,
      });
    },
    [commandAccess],
  );

  useEffect(() => {
    if (openedDefaultRef.current || !commandAccess?.canExecute()) {
      return;
    }
    openedDefaultRef.current = true;
    if (currentViewId || context.file?.type === 'db' || context.file?.type === 'menu') return;
    void commandAccess.execute('workbench.openView', {
      viewId: 'dictionary.resources',
      label: '数据与资源',
    });
  }, [commandAccess, currentViewId, context.file?.type]);

  return (
    <div className="dictionary-sidebar">
      <div className="dictionary-sidebar__brand">
        <div className="dictionary-sidebar__brand-icon">
          <BookA size={18} />
        </div>
        <div>
          <div className="dictionary-sidebar__brand-title">配置与管理</div>
          <div className="dictionary-sidebar__brand-subtitle">项目资源、业务与访问权限</div>
        </div>
      </div>

      <nav className="dictionary-sidebar__nav" aria-label="配置与管理">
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
    </div>
  );
}
