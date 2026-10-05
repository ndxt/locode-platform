import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from 'react';
import type {
  BottomPanelTabContribution,
  BottomPanelTabRenderContext,
} from '@shenbi/editor-plugin-api';
import { getConsoleTabIds } from '../ui/console-tabs';

/** Workspace/open-file UI state only; document editing stays in the owning renderer. */
export function useBottomPanel({
  workspaceId,
  openFileIds,
  context,
  contributions,
  visible,
  show,
}: {
  workspaceId: string;
  openFileIds: readonly string[];
  context: BottomPanelTabRenderContext;
  contributions: readonly BottomPanelTabContribution[];
  visible: boolean;
  show: () => void;
}) {
  const [revision, notify] = useReducer((n: number) => n + 1, 0);
  const [state, setState] = useState<{ workspace: string; tabs: Record<string, string> }>({
    workspace: workspaceId,
    tabs: {},
  });
  const [maximized, setMaximized] = useState(false);
  const key = context.file?.id ?? '';
  useEffect(() => {
    const cleanups = contributions.map((tab) => tab.subscribe?.(notify));
    return () => cleanups.forEach((cleanup) => cleanup?.());
  }, [contributions]);
  const applicableContributions = useMemo(
    () =>
      contributions.filter(
        (tab) =>
          (!tab.fileTypes ||
            Boolean(context.file?.type && tab.fileTypes.includes(context.file.type))) &&
          (!tab.shouldRender || tab.shouldRender(context)),
      ),
    [contributions, context, revision],
  );
  const tabIds = useMemo(
    () => getConsoleTabIds(context.file?.type, applicableContributions),
    [context.file?.type, applicableContributions],
  );
  const tabs = useMemo(
    () => applicableContributions.filter((tab) => tabIds.includes(tab.id)),
    [applicableContributions, tabIds],
  );
  const savedTab = state.workspace === workspaceId ? state.tabs[key] : undefined;
  const activeTab = savedTab && tabIds.includes(savedTab) ? savedTab : tabIds[0]!;
  const activeContribution = tabs.find((tab) => tab.id === activeTab);
  const current = useRef({ context, activeContribution, tabIds });
  current.current = { context, activeContribution, tabIds };
  useLayoutEffect(() => {
    if (!visible) return;
    const owner = { context, activeContribution };
    return () => owner.activeContribution?.onDeactivate?.(owner.context);
    // Content updates do not end a cell edit; only panel/file lifecycle does.
  }, [visible, activeTab, key, workspaceId]);
  useEffect(() => {
    setState((previous) => {
      const allowed = new Set([...openFileIds, '']);
      if (previous.workspace !== workspaceId) return { workspace: workspaceId, tabs: {} };
      if (Object.keys(previous.tabs).every((id) => allowed.has(id))) return previous;
      return {
        workspace: workspaceId,
        tabs: Object.fromEntries(Object.entries(previous.tabs).filter(([id]) => allowed.has(id))),
      };
    });
  }, [workspaceId, openFileIds]);
  const select = useCallback(
    (id: string) => {
      const owner = current.current;
      if (!owner.tabIds.includes(id)) return;
      owner.activeContribution?.onDeactivate?.(owner.context);
      setState((previous) => ({
        workspace: workspaceId,
        tabs: { ...(previous.workspace === workspaceId ? previous.tabs : {}), [key]: id },
      }));
    },
    [workspaceId, key],
  );
  const request = useCallback(
    (id: string) => {
      if (!current.current.tabIds.includes(id)) return;
      select(id);
      show();
    },
    [select, show],
  );
  return { tabs, activeTab, select, request, maximized, setMaximized };
}
