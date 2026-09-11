import { usePageDebugStore, type PageDebugFileState } from './pageDebugStore';
import { useRuntimeLogStore } from './runtimeLogStore';
import { useExecutionStore } from './executionStore';
import { setDebugWorkspaceIdentity, setDebugOpenFiles } from './debug-data-budget';

const configurations = new WeakMap<
  object,
  Record<string, Pick<PageDebugFileState, 'breakpoints' | 'mockParamsJson'>>
>();
let currentScope: object | undefined;

/** Host-only lifecycle bridge; workspace/file identities never come from document JSON ids. */
export function connectDebugWorkspace(
  scope: object,
  getOpenIds: () => ReadonlySet<string>,
  subscribe: (callback: () => void) => () => void,
  restrictToOpenFiles = true,
): () => void {
  if (setDebugWorkspaceIdentity(scope)) {
    useExecutionStore.getState().setWorkspaceIdentity(scope);
    const store = usePageDebugStore.getState();
    if (currentScope)
      configurations.set(
        currentScope,
        Object.fromEntries(
          Object.entries(store.files).map(([id, file]) => [
            id,
            {
              breakpoints: file.breakpoints,
              ...(file.mockParamsJson !== undefined ? { mockParamsJson: file.mockParamsJson } : {}),
            },
          ]),
        ),
      );
    for (const id of Object.keys(store.files)) store.releaseFile(id);
    usePageDebugStore.setState({ files: {} });
    for (const [id, config] of Object.entries(configurations.get(scope) ?? {})) {
      // Use the public configuration operations to keep execution state empty.
      for (const key of Object.keys(config.breakpoints))
        usePageDebugStore.getState().toggleBreakpoint(id, key);
      if (config.mockParamsJson !== undefined)
        usePageDebugStore.getState().setMockParamsJson(id, config.mockParamsJson);
    }
    useRuntimeLogStore.getState().clearAllLogs();
    useExecutionStore.getState().clearResult();
    currentScope = scope;
  }
  let previous = new Set(getOpenIds());
  const update = () => {
    const next = new Set(getOpenIds());
    setDebugOpenFiles(restrictToOpenFiles ? next : undefined);
    for (const id of previous)
      if (!next.has(id)) {
        usePageDebugStore.getState().releaseFile(id);
        useRuntimeLogStore.getState().clearFileLogs(id);
        if (useExecutionStore.getState().debugTarget?.fileId === id)
          useExecutionStore.getState().setDebugTarget(null);
      }
    previous = next;
  };
  update();
  const unsubscribe = subscribe(update);
  return () => {
    unsubscribe();
    setDebugOpenFiles(new Set());
    for (const id of new Set([...previous, ...Object.keys(usePageDebugStore.getState().files)])) {
      usePageDebugStore.getState().releaseFile(id);
      useRuntimeLogStore.getState().clearFileLogs(id);
    }
    useExecutionStore.getState().clearResult();
    useExecutionStore.getState().setDebugTarget(null);
  };
}
