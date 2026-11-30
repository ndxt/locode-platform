import {
  createContext,
  useContext,
  useEffect,
  useId,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent,
  type ReactNode,
  type Ref,
} from 'react';
import { App as AntdApp, Button, Dropdown, Empty, Spin } from 'antd';
import { CloseOutlined, DownOutlined } from '@ant-design/icons';
import { useBlocker, useLocation, useNavigate, useNavigationType } from 'react-router-dom';
import type { RuntimeRouterAdapter } from '@shenbi/engine';
import type { RuntimeWorkspaceAdapter } from '@shenbi/schema';
import { applicationsText as t } from '../../i18n';
import { runtimePageEntryQuery } from '../runtime-router';
import {
  WorkspaceController,
  type WorkspaceLocation,
  type WorkspacePageSnapshot,
  type WorkspaceTab,
} from './controller';
import type { AssistantPageWorkspace } from '../agent/assistant-page-workspace';
import './workspace.css';

interface WorkspacePageContextValue {
  adapter: RuntimeWorkspaceAdapter;
  router: RuntimeRouterAdapter;
  active: boolean;
  popupContainer: HTMLElement | null;
  location: WorkspaceLocation;
  pageId: string;
  assistantEntry?: boolean | undefined;
  assistantWorkspace?: AssistantPageWorkspace | undefined;
}
const WorkspacePageContext = createContext<WorkspacePageContextValue | undefined>(undefined);
export const useWorkspacePage = () => useContext(WorkspacePageContext);
export interface ApplicationWorkspaceHandle {
  open: WorkspaceController['open'];
  openForAssistant: WorkspaceController['openForAssistant'];
  confirmLeave: () => Promise<boolean>;
}
export interface ApplicationWorkspaceTemporaryTab {
  id: string;
  title: string;
  content: ReactNode;
  flush: () => boolean | Promise<boolean>;
  onClose: () => void;
  openRequest?: number | undefined;
}
interface Props {
  applicationId: string;
  assistantWorkspace?: AssistantPageWorkspace | undefined;
  storageKey?: string | undefined;
  page: WorkspacePageSnapshot;
  children: ReactNode;
  onReload?: (() => void) | undefined;
  temporaryTab?: ApplicationWorkspaceTemporaryTab | undefined;
  ref?: Ref<ApplicationWorkspaceHandle>;
}

function WorkspaceTabPage({
  tab,
  active,
  assistantWorkspace,
}: {
  tab: WorkspaceTab;
  active: boolean;
  assistantWorkspace?: AssistantPageWorkspace | undefined;
}) {
  const rootRef = useRef<HTMLElement>(null);
  const [popupContainer, setPopupContainer] = useState<HTMLDivElement | null>(null);
  const value = useMemo(
    () => ({
      adapter: tab.adapter,
      router: tab.router,
      active,
      popupContainer,
      location: tab.route,
      pageId: tab.pageId,
      assistantEntry: Boolean(tab.assistantEntryDigest),
      assistantWorkspace,
    }),
    [tab, tab.route, active, popupContainer, assistantWorkspace],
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
        <div className="application-workspace-scroll">
          {tab.assistantRejected ? (
            <div role="alert">{t('assistantPageChanged')}</div>
          ) : (
            (tab.content ?? <Spin />)
          )}
        </div>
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
  assistantWorkspace,
  storageKey,
  page,
  children,
  onReload,
  temporaryTab,
  ref,
}: Props) {
  const location = useLocation();
  const navigate = useNavigate();
  const navigationType = useNavigationType();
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
        storageKey,
        onReload,
      ),
  );
  useSyncExternalStore(controller.subscribe, controller.getSnapshot, controller.getSnapshot);
  const temporaryDomId = useId();
  const temporaryTabRef = useRef(temporaryTab);
  const previousLocation = useRef(location);
  const closingTemporary = useRef(false);
  const [temporarySelected, setTemporarySelected] = useState(Boolean(temporaryTab));
  useLayoutEffect(() => {
    temporaryTabRef.current = temporaryTab;
  }, [temporaryTab]);
  // A later open or a scope change owns the new descriptor.
  const isCurrentTemporaryTab = (tab: ApplicationWorkspaceTemporaryTab) =>
    temporaryTabRef.current?.id === tab.id &&
    temporaryTabRef.current.openRequest === tab.openRequest;
  const flushTemporaryTab = async (tab: ApplicationWorkspaceTemporaryTab) => {
    const flushed = await tab.flush();
    if (!flushed && isCurrentTemporaryTab(tab)) setTemporarySelected(true);
    return flushed;
  };
  controller.updateHost(
    navigate,
    confirm,
    onReload,
    temporaryTab ? () => flushTemporaryTab(temporaryTab) : undefined,
  );
  useLayoutEffect(() => {
    const previous = previousLocation.current;
    previousLocation.current = location;
    if (
      previous !== location &&
      controller.pageId(location.pathname) &&
      (navigationType === 'POP' ||
        previous.pathname !== location.pathname ||
        previous.hash !== location.hash ||
        runtimePageEntryQuery(previous) !== runtimePageEntryQuery(location))
    )
      setTemporarySelected(false);
  }, [controller, location, navigationType]);
  const temporaryId = temporaryTab?.id;
  const openRequest = temporaryTab?.openRequest;
  useLayoutEffect(() => {
    setTemporarySelected(Boolean(temporaryId));
  }, [temporaryId, openRequest]);
  const blocker = useBlocker(({ nextLocation }) => controller.shouldBlock(nextLocation));
  const confirming = useRef(false);
  const lifetime = useRef(0);
  useEffect(() => {
    if (blocker.state !== 'blocked' || confirming.current) return;
    confirming.current = true;
    controller.blockBack();
    void (controller.leavesWorkspace(blocker.location) ? controller.confirmLeave() : confirm())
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
  }, [controller, location, page.pageId, page.ready, page.title, page.assistantDigest, children]);
  useImperativeHandle(
    ref,
    () => ({
      open: async (...args) => {
        await controller.open(...args);
        setTemporarySelected(false);
      },
      openForAssistant: async (to, digest) => {
        const temporary = temporaryTabRef.current;
        if (temporary && !(await flushTemporaryTab(temporary)))
          throw new Error(t('assistantPageChanged'));
        const receipt = await controller.openForAssistant(to, digest);
        if (temporaryTabRef.current !== temporary) throw new Error(t('assistantPageChanged'));
        setTemporarySelected(false);
        return receipt;
      },
      confirmLeave: () => controller.confirmLeave(),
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

  const tabIds = controller.tabs.map((tab) => tab.id);
  if (temporaryTab) tabIds.push(temporaryDomId);
  const activeId =
    temporaryTab && (temporarySelected || !controller.activeId)
      ? temporaryDomId
      : controller.activeId;
  const automaticOpenBlocked = activeId === temporaryDomId || controller.dirty;
  useLayoutEffect(() => {
    assistantWorkspace?.select(
      activeId === temporaryDomId ? undefined : activeId,
      automaticOpenBlocked,
    );
  }, [assistantWorkspace, activeId, temporaryDomId, automaticOpenBlocked]);
  useLayoutEffect(() => () => assistantWorkspace?.select(undefined), [assistantWorkspace]);
  const activate = (id: string) => {
    setTemporarySelected(id === temporaryDomId);
    if (id !== temporaryDomId) controller.activate(id);
  };
  const close = async (ids: string[]) => {
    const closingTab = ids.includes(temporaryDomId) ? temporaryTabRef.current : undefined;
    const pageIds = ids.filter((id) => id !== temporaryDomId);
    if (!closingTab) {
      await controller.close(pageIds);
      return;
    }
    if (closingTemporary.current) return;
    closingTemporary.current = true;
    try {
      if (!(await flushTemporaryTab(closingTab)) || !isCurrentTemporaryTab(closingTab)) return;
      if (pageIds.length > 0 && !(await controller.close(pageIds))) return;
      if (isCurrentTemporaryTab(closingTab)) temporaryTabRef.current?.onClose();
    } finally {
      closingTemporary.current = false;
    }
  };
  const commands = (tab?: WorkspaceTab) => [
    ...(tab
      ? [
          { key: 'refresh', label: t('workspaceRefreshData'), disabled: !tab.refresh },
          { key: 'reload', label: t('workspaceReload') },
          { type: 'divider' as const },
        ]
      : []),
    { key: 'close', label: t('workspaceClose') },
    { key: 'others', label: t('workspaceCloseOthers') },
    { key: 'right', label: t('workspaceCloseRight') },
    { key: 'all', label: t('workspaceCloseAll') },
  ];
  const run = (command: string, id: string) => {
    if (command === 'refresh') {
      void controller.refresh(id);
      return;
    }
    if (command === 'reload') {
      void controller.reloadTab(id);
      return;
    }
    const index = tabIds.indexOf(id);
    void close(
      tabIds.filter(
        (item, i) =>
          command === 'all' ||
          (command === 'others' && item !== id) ||
          (command === 'right' && i > index) ||
          (command === 'close' && item === id),
      ),
    );
  };
  const handleTabKey = (event: KeyboardEvent, id: string) => {
    if (event.key === 'Delete') {
      event.preventDefault();
      void close([id]);
      return;
    }
    const index = tabIds.indexOf(id);
    const nextIndex =
      event.key === 'ArrowRight'
        ? (index + 1) % tabIds.length
        : event.key === 'ArrowLeft'
          ? (index - 1 + tabIds.length) % tabIds.length
          : event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? tabIds.length - 1
              : -1;
    if (nextIndex < 0) return;
    event.preventDefault();
    const next = tabIds[nextIndex]!;
    activate(next);
    document.getElementById(`label-${next}`)?.focus();
  };
  const tabButtons = (id: string, title: string, label: ReactNode = title) => (
    <>
      <button
        id={`label-${id}`}
        role="tab"
        aria-controls={`panel-${id}`}
        aria-selected={activeId === id}
        tabIndex={activeId === id ? 0 : -1}
        onAuxClick={(event) => {
          if (event.button === 1) {
            event.preventDefault();
            void close([id]);
          }
        }}
        onKeyDown={(event) => handleTabKey(event, id)}
        title={title}
        onClick={() => activate(id)}
      >
        {label}
      </button>
      <button
        className="application-workspace-close"
        aria-label={`${t('workspaceClose')} ${title}`}
        onClick={() => void close([id])}
      >
        <CloseOutlined />
      </button>
    </>
  );
  const activePage = controller.tabs.find((tab) => tab.id === activeId);
  return (
    <div className="application-workspace" data-application-workspace="true">
      <div className="application-workspace-bar">
        <div className="application-workspace-tabs" role="tablist" aria-label={t('workspaceTabs')}>
          {controller.tabs.map((tab) => (
            <Dropdown
              key={tab.id}
              trigger={['contextMenu']}
              menu={{ items: commands(tab), onClick: ({ key }) => run(key, tab.id) }}
            >
              <div
                className={`application-workspace-tab${activeId === tab.id ? ' is-active' : ''}`}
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
                {tabButtons(
                  tab.id,
                  controller.title(tab),
                  <>
                    {tab.dirtyOwners.size > 0 ? '● ' : ''}
                    {controller.title(tab)}
                    {tab.pending ? ' •' : ''}
                    {tab.refreshing ? ' …' : ''}
                  </>,
                )}
              </div>
            </Dropdown>
          ))}
          {temporaryTab && (
            <Dropdown
              trigger={['contextMenu']}
              menu={{ items: commands(), onClick: ({ key }) => run(key, temporaryDomId) }}
            >
              <div
                className={`application-workspace-tab${activeId === temporaryDomId ? ' is-active' : ''}`}
              >
                {tabButtons(temporaryDomId, temporaryTab.title)}
              </div>
            </Dropdown>
          )}
        </div>
        <Dropdown
          trigger={['click']}
          menu={{
            items: [
              ...controller.tabs.map((tab) => ({ key: tab.id, label: controller.title(tab) })),
              ...(temporaryTab ? [{ key: temporaryDomId, label: temporaryTab.title }] : []),
            ],
            onClick: ({ key }) => activate(key),
          }}
        >
          <Button type="text" icon={<DownOutlined />} aria-label={t('workspaceTabs')} />
        </Dropdown>
        {activeId && (
          <Dropdown
            trigger={['click']}
            menu={{
              items: commands(activePage),
              onClick: ({ key }) => run(key, activeId),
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
            active={tab.id === activeId}
            assistantWorkspace={assistantWorkspace}
          />
        ))}
        {temporaryTab && (
          <section
            key={temporaryTab.id}
            className="application-workspace-page"
            role="tabpanel"
            id={`panel-${temporaryDomId}`}
            aria-labelledby={`label-${temporaryDomId}`}
            hidden={activeId !== temporaryDomId}
            inert={activeId !== temporaryDomId}
          >
            <div className="application-workspace-scroll">{temporaryTab.content}</div>
          </section>
        )}
        {!activeId && <Empty description={t('workspaceEmpty')} />}
      </div>
    </div>
  );
}
