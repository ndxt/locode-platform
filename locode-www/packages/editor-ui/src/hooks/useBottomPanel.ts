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
import { isDiagnosticPresentationEnabled } from '../diagnostics/diagnostic-presentation';

const builtins = new Set(['problems', 'output', 'debug', 'terminal', 'resources']);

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
  const tabs = useMemo(
    () =>
      contributions.filter(
        (tab) =>
          (!tab.fileTypes ||
            Boolean(context.file?.type && tab.fileTypes.includes(context.file.type))) &&
          (!tab.shouldRender || tab.shouldRender(context)),
      ),
    [contributions, context, revision],
  );
  const savedTab = state.workspace === workspaceId ? state.tabs[key] : undefined;
  const showProblems = isDiagnosticPresentationEnabled(context.file?.type);
  const activeTab =
    savedTab &&
    (showProblems || savedTab !== 'problems') &&
    (builtins.has(savedTab) || tabs.some((tab) => tab.id === savedTab))
      ? savedTab
      : showProblems
        ? 'problems'
        : 'debug';
  const activeContribution = tabs.find((tab) => tab.id === activeTab);
  const current = useRef({ context, activeContribution });
  current.current = { context, activeContribution };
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
      owner.activeContribution?.onDeactivate?.(owner.context);
      const nextId =
        id === 'problems' && !isDiagnosticPresentationEnabled(owner.context.file?.type)
          ? 'debug'
          : id;
      setState((previous) => ({
        workspace: workspaceId,
        tabs: { ...(previous.workspace === workspaceId ? previous.tabs : {}), [key]: nextId },
      }));
    },
    [workspaceId, key],
  );
  const availableTabs = useRef(tabs);
  availableTabs.current = tabs;
  const request = useCallback(
    (id: string) => {
      if (id === 'problems' && !isDiagnosticPresentationEnabled(current.current.context.file?.type))
        return;
      if (!builtins.has(id) && !availableTabs.current.some((tab) => tab.id === id)) return;
      select(id);
      show();
    },
    [select, show],
  );
  return { tabs, activeTab, select, request, maximized, setMaximized };
}
