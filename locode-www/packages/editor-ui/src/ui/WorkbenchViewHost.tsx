import React from 'react';
import { ConfigProvider } from 'antd';
import { isWorkbenchTabState, type TabState, type WorkbenchTabState } from '@shenbi/editor-core';
import type {
  CanvasRendererHostRuntime,
  InspectorTabRequestOptions,
  PluginContext,
  WorkbenchViewContribution,
  WorkbenchViewRenderContext,
} from '@shenbi/editor-plugin-api';

interface WorkbenchViewHostProps {
  views: WorkbenchViewContribution[];
  tabs: readonly TabState[];
  activeTabId: string | undefined;
  context: PluginContext;
  onContentChange: (fileId: string, content: Record<string, unknown>) => void;
  onCanvasRuntimeReady: (runtime: CanvasRendererHostRuntime | null) => void;
  requestInspectorTab: (tabId: string, options?: InspectorTabRequestOptions) => void;
}

function WorkbenchViewSlot({
  view,
  tab,
  active,
  context,
  onContentChange,
  onCanvasRuntimeReady,
  requestInspectorTab,
}: Omit<WorkbenchViewHostProps, 'views' | 'tabs' | 'activeTabId'> & {
  view: WorkbenchViewContribution;
  tab: WorkbenchTabState;
  active: boolean;
}) {
  const activeRef = React.useRef(active);
  activeRef.current = active;
  const [container, setContainer] = React.useState<HTMLDivElement | null>(null);
  const getPopupContainer = React.useCallback(() => container!, [container]);
  const tabContext = React.useMemo<WorkbenchViewRenderContext>(
    () => ({
      active,
      fileId: tab.fileId,
      fileName: tab.fileName,
      viewId: tab.viewId,
      ...(tab.instanceId ? { instanceId: tab.instanceId } : {}),
      ...(tab.params ? { params: tab.params } : {}),
      document: { updateContent: (content) => onContentChange(tab.fileId, content) },
      onCanvasRuntimeReady: (runtime) => {
        if (activeRef.current) onCanvasRuntimeReady(runtime);
      },
      requestInspectorTab: (tabId, options) => {
        if (activeRef.current) requestInspectorTab(tabId, options);
      },
    }),
    [active, tab, onContentChange, onCanvasRuntimeReady, requestInspectorTab],
  );
  return (
    <div
      ref={setContainer}
      hidden={!active}
      style={active ? undefined : { display: 'none' }}
      className="flex-1 min-h-0 overflow-hidden"
      data-workbench-tab={tab.fileId}
    >
      {!view.keepAlive ? (
        view.render(context, tabContext)
      ) : container ? (
        // Popups belong to the tab too: a hidden tab must not leave a modal over the active file.
        <ConfigProvider getPopupContainer={getPopupContainer}>
          {view.render(context, tabContext)}
        </ConfigProvider>
      ) : null}
    </div>
  );
}

/** Retains only activated, still-open tabs that explicitly request the normal keep-alive lifecycle. */
export function WorkbenchViewHost({ views, tabs, activeTabId, ...props }: WorkbenchViewHostProps) {
  const [activated, setActivated] = React.useState<Map<string, string>>(() => new Map());
  React.useEffect(() => {
    setActivated((previous) => {
      const next = new Map<string, string>();
      for (const tab of tabs) {
        if (!isWorkbenchTabState(tab)) continue;
        const view = views.find((entry) => entry.id === tab.viewId);
        if (view?.keepAlive && (tab.fileId === activeTabId || previous.get(tab.fileId) === view.id))
          next.set(tab.fileId, view.id);
      }
      return next.size === previous.size &&
        [...next].every(([id, view]) => previous.get(id) === view)
        ? previous
        : next;
    });
  }, [activeTabId, tabs, views]);

  return tabs.filter(isWorkbenchTabState).map((tab) => {
    const view = views.find((entry) => entry.id === tab.viewId);
    const active = tab.fileId === activeTabId;
    if (!view || (!active && (!view.keepAlive || activated.get(tab.fileId) !== view.id)))
      return null;
    return <WorkbenchViewSlot key={tab.fileId} {...props} view={view} tab={tab} active={active} />;
  });
}
