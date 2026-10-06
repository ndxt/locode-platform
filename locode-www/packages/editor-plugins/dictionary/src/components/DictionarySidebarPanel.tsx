import { dictionaryText, useDictionaryLocale } from '../i18n';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getPluginCommandAccess, type SidebarTabRenderContext } from '@shenbi/editor-plugin-api';
import {
  BookA,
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
  {
    id: 'dictionary.resources',
    get label() {
      return dictionaryText('dataAndResources');
    },
    get description() {
      return dictionaryText('projectResourceConfiguration');
    },
    icon: Database,
  },
  {
    id: 'permission.menu',
    get label() {
      return dictionaryText('businessModules');
    },
    get description() {
      return dictionaryText('businessDescription');
    },
    icon: Menu,
  },
  {
    id: 'dictionary.dict',
    get label() {
      return dictionaryText('dictionary');
    },
    get description() {
      return dictionaryText('dictionaryDescription');
    },
    icon: BookA,
  },
  {
    id: 'dictionary.validation',
    get label() {
      return dictionaryText('validationRule');
    },
    get description() {
      return dictionaryText('validationDescription');
    },
    icon: ListChecks,
  },
  {
    id: 'permission.role',
    get label() {
      return dictionaryText('roleManagement');
    },
    get description() {
      return dictionaryText('roleDescription');
    },
    icon: UserCog,
  },
  {
    id: 'permission.grant',
    get label() {
      return dictionaryText('permissionManagement');
    },
    get description() {
      return dictionaryText('permissionDescription');
    },
    icon: SquareCheck,
  },
  {
    id: 'dictionary.permissionExpression',
    get label() {
      return dictionaryText('permissionExpression');
    },
    get description() {
      return dictionaryText('expressionDescription');
    },
    icon: FileTerminal,
  },
];

export function DictionarySidebarPanel({ context }: DictionarySidebarPanelProps) {
  useDictionaryLocale();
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
      get label() {
        return dictionaryText('dataAndResources');
      },
    });
  }, [commandAccess, currentViewId, context.file?.type]);

  return (
    <div className="dictionary-sidebar">
      <div className="dictionary-sidebar__brand">
        <div className="dictionary-sidebar__brand-icon">
          <BookA size={18} />
        </div>
        <div>
          <div className="dictionary-sidebar__brand-title">
            {dictionaryText('configurationAndManagement')}
          </div>
          <div className="dictionary-sidebar__brand-subtitle">
            {dictionaryText('configurationDescription')}
          </div>
        </div>
      </div>

      <nav
        className="dictionary-sidebar__nav"
        aria-label={dictionaryText('configurationAndManagement')}
      >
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
