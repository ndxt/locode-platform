import {
  createContext,
  useContext,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
  type Ref,
} from 'react';
import { App as AntdApp, Button, Dropdown, Empty, Spin } from 'antd';
import { CloseOutlined, DownOutlined } from '@ant-design/icons';
import { useBlocker, useLocation, useNavigate } from 'react-router-dom';
import type { RuntimeRouterAdapter } from '@shenbi/engine';
import type { RuntimeWorkspaceAdapter } from '@shenbi/schema';
import { applicationsText as t } from '../../i18n';
import {
  WorkspaceController,
  type WorkspaceLocation,
  type WorkspacePageSnapshot,
  type WorkspaceTab,
} from './controller';
import './workspace.css';

interface WorkspacePageContextValue {
  adapter: RuntimeWorkspaceAdapter;
  router: RuntimeRouterAdapter;
  active: boolean;
  popupContainer: HTMLElement | null;
  location: WorkspaceLocation;
}
const WorkspacePageContext = createContext<WorkspacePageContextValue | undefined>(undefined);
export const useWorkspacePage = () => useContext(WorkspacePageContext);
export interface ApplicationWorkspaceHandle {
  open: WorkspaceController['open'];
  confirmLeave: () => Promise<boolean>;
}
interface Props {
  applicationId: string;
  scope: string;
  restoreTabs: boolean;
  page: WorkspacePageSnapshot;
  children: ReactNode;
  onReload?: (() => void) | undefined;
  ref?: Ref<ApplicationWorkspaceHandle>;
}

function WorkspaceTabPage({ tab, active }: { tab: WorkspaceTab; active: boolean }) {
  const rootRef = useRef<HTMLElement>(null);
  const [popupContainer, setPopupContainer] = useState<HTMLDivElement | null>(null);
  const value = useMemo(
    () => ({
      adapter: tab.adapter,
      router: tab.router,
      active,
      popupContainer,
      location: tab.route,
    }),
    [tab, tab.route, active, popupContainer],
  );
  useLayoutEffect(() => {
    tab.captureScroll = () => {
      const nodes = Array.from(
        rootRef.current?.querySelectorAll<HTMLElement>(
          '.application-workspace-scroll, .ant-table-body, .ant-table-content, [data-workspace-scroll]',
        ) ?? [],
      );
      const positions = nodes.map((node) => ({ node, top: node.scrollTop, left: node.scrollLeft }));
      return () => {
        requestAnimationFrame(() =>
          positions.forEach(({ node, top, left }) => {
            if (node.isConnected) {
              node.scrollTop = top;
              node.scrollLeft = left;
            }
          }),
        );
      };
    };
    return () => {
      tab.captureScroll = undefined;
    };
  }, [tab]);
  return (
    <WorkspacePageContext.Provider value={value}>
      <section
        ref={rootRef}
        className="application-workspace-page"
        role="tabpanel"
        id={`panel-${tab.id}`}
        aria-labelledby={`label-${tab.id}`}
        hidden={!active}
        inert={!active}
        data-workspace-instance={tab.id}
      >
        <div className="application-workspace-scroll">{tab.content ?? <Spin />}</div>
        <div className="application-workspace-overlays" ref={setPopupContainer} />
      </section>
    </WorkspacePageContext.Provider>
  );
}

export function ApplicationWorkspace(props: Props) {
  return (
    <AntdApp style={{ height: '100%', minHeight: 0 }}>
      <ApplicationWorkspaceContent {...props} />
    </AntdApp>
  );
}
function ApplicationWorkspaceContent({
  applicationId,
  scope,
  restoreTabs,
  page,
  children,
  onReload,
  ref,
}: Props) {
  const location = useLocation();
  const navigate = useNavigate();
  const { modal, message } = AntdApp.useApp();
  const confirm = () =>
    new Promise<boolean>((resolve) => {
      modal.confirm({
        title: t('workspaceUnsavedTitle'),
        content: t('workspaceUnsavedContent'),
        okText: t('workspaceDiscard'),
        cancelText: t('cancel'),
        onOk: () => resolve(true),
        onCancel: () => resolve(false),
      });
    });
  const [controller] = useState(
    () =>
      new WorkspaceController(
        applicationId,
        navigate,
        confirm,
        (reason) => {
          void message.warning(t(reason === 'limit' ? 'workspaceLimit' : 'workspaceRefreshFailed'));
        },
        restoreTabs ? `locode:applications:workspace:v1:${scope}` : undefined,
        onReload,
      ),
  );
  controller.updateHost(navigate, confirm, onReload);
  useSyncExternalStore(controller.subscribe, controller.getSnapshot, controller.getSnapshot);
  const blocker = useBlocker(({ nextLocation }) => controller.shouldBlock(nextLocation));
  const confirming = useRef(false);
  const lifetime = useRef(0);
  useEffect(() => {
    if (blocker.state !== 'blocked' || confirming.current) return;
    confirming.current = true;
    controller.blockBack();
    void confirm()
      .then((allowed) => {
        if (allowed) blocker.proceed?.();
        else {
          controller.cancelBack();
          blocker.reset?.();
        }
      })
      .finally(() => {
        confirming.current = false;
      });
  }, [blocker.state]);
  useLayoutEffect(() => {
    controller.receive(location, page, children);
  }, [controller, location, page.pageId, page.ready, page.title, children]);
  useImperativeHandle(
    ref,
    () => ({
      open: controller.open.bind(controller),
      confirmLeave: () => controller.guard(controller.tabs),
    }),
    [controller],
  );
  useEffect(() => {
    const generation = ++lifetime.current;
    const beforeUnload = (event: BeforeUnloadEvent) => {
      if (controller.dirty) {
        event.preventDefault();
        event.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', beforeUnload);
    return () => {
      window.removeEventListener('beforeunload', beforeUnload);
      // React Strict Mode replays effects without destroying the live workspace.
      queueMicrotask(() => {
        if (lifetime.current === generation) controller.dispose();
      });
    };
  }, [controller]);

  const commands = (tab: WorkspaceTab) => [
    { key: 'refresh', label: t('workspaceRefreshData'), disabled: !tab.refresh },
    { key: 'reload', label: t('workspaceReload') },
    { type: 'divider' as const },
    { key: 'close', label: t('workspaceClose') },
    { key: 'others', label: t('workspaceCloseOthers') },
    { key: 'right', label: t('workspaceCloseRight') },
    { key: 'all', label: t('workspaceCloseAll') },
  ];
  const run = (command: string, tab: WorkspaceTab) => {
    if (command === 'refresh') {
      void controller.refresh(tab.id);
      return;
    }
    if (command === 'reload') {
      void controller.reloadTab(tab.id);
      return;
    }
    const index = controller.tabs.indexOf(tab);
    void controller.close(
      controller.tabs
        .filter(
          (item, i) =>
            command === 'all' ||
            (command === 'others' && item.id !== tab.id) ||
            (command === 'right' && i > index) ||
            (command === 'close' && item.id === tab.id),
        )
        .map((item) => item.id),
    );
  };
  return (
    <div className="application-workspace" data-application-workspace="true">
      <div className="application-workspace-bar">
        <div className="application-workspace-tabs" role="tablist" aria-label={t('workspaceTabs')}>
          {controller.tabs.map((tab) => (
            <Dropdown
              key={tab.id}
              trigger={['contextMenu']}
              menu={{ items: commands(tab), onClick: ({ key }) => run(key, tab) }}
            >
              <div
                className={`application-workspace-tab${controller.activeId === tab.id ? ' is-active' : ''}`}
                draggable
                onDragStart={(event) =>
                  event.dataTransfer.setData('application/x-locode-tab', tab.id)
                }
                onDragOver={(event) => event.preventDefault()}
                onDrop={(event) => {
                  event.preventDefault();
                  controller.reorder(
                    event.dataTransfer.getData('application/x-locode-tab'),
                    tab.id,
                  );
                }}
              >
                <button
                  id={`label-${tab.id}`}
                  role="tab"
                  aria-controls={`panel-${tab.id}`}
                  aria-selected={controller.activeId === tab.id}
                  tabIndex={controller.activeId === tab.id ? 0 : -1}
                  onAuxClick={(event) => {
                    if (event.button === 1) {
                      event.preventDefault();
                      void controller.close([tab.id]);
                    }
                  }}
                  onKeyDown={(event) => {
                    const index = controller.tabs.indexOf(tab);
                    const nextIndex =
                      event.key === 'ArrowRight'
                        ? (index + 1) % controller.tabs.length
                        : event.key === 'ArrowLeft'
                          ? (index - 1 + controller.tabs.length) % controller.tabs.length
                          : event.key === 'Home'
                            ? 0
                            : event.key === 'End'
                              ? controller.tabs.length - 1
                              : -1;
                    if (nextIndex >= 0) {
                      event.preventDefault();
                      const next = controller.tabs[nextIndex]!;
                      controller.activate(next.id);
                      document.getElementById(`label-${next.id}`)?.focus();
                    }
                    if (event.key === 'Delete') {
                      event.preventDefault();
                      void controller.close([tab.id]);
                    }
                  }}
                  title={controller.title(tab)}
                  onClick={() => controller.activate(tab.id)}
                >
                  {tab.dirtyOwners.size > 0 ? '● ' : ''}
                  {controller.title(tab)}
                  {tab.pending ? ' •' : ''}
                  {tab.refreshing ? ' …' : ''}
                </button>
                <button
                  className="application-workspace-close"
                  aria-label={`${t('workspaceClose')} ${controller.title(tab)}`}
                  onClick={() => {
                    void controller.close([tab.id]);
                  }}
                >
                  <CloseOutlined />
                </button>
              </div>
            </Dropdown>
          ))}
        </div>
        <Dropdown
          trigger={['click']}
          menu={{
            items: controller.tabs.map((tab) => ({ key: tab.id, label: controller.title(tab) })),
            onClick: ({ key }) => controller.activate(key),
          }}
        >
          <Button type="text" icon={<DownOutlined />} aria-label={t('workspaceTabs')} />
        </Dropdown>
        {controller.tabs.find((tab) => tab.id === controller.activeId) && (
          <Dropdown
            trigger={['click']}
            menu={{
              items: commands(controller.tabs.find((tab) => tab.id === controller.activeId)!),
              onClick: ({ key }) =>
                run(key, controller.tabs.find((tab) => tab.id === controller.activeId)!),
            }}
          >
            <Button type="text" aria-label={t('workspaceActions')}>
              ···
            </Button>
          </Dropdown>
        )}
      </div>
      <div className="application-workspace-content">
        {controller.tabs.map((tab) => (
          <WorkspaceTabPage
            key={`${tab.id}:${tab.revision}`}
            tab={tab}
            active={tab.id === controller.activeId}
          />
        ))}
        {!controller.activeId && <Empty description={t('workspaceEmpty')} />}
      </div>
    </div>
  );
}
