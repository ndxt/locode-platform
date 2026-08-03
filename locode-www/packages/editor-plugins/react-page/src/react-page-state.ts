import { useSyncExternalStore } from 'react';
import type { ReactPageDiagnostic } from './react-page-compiler';
import {
  applyReactPageJsxChildrenPatch,
  applyReactPageJsxEventsPatch,
  applyReactPageJsxPropsPatch,
  createReactPageComponentSnippet,
  findReactPageJsxNode,
  insertReactPageJsxSnippet,
  parseReactPageJsx,
  type ReactPageJsxNode,
} from './react-page-jsx';

export interface ReactPageCompileState {
  ok: boolean;
  error?: string | undefined;
  diagnostics: ReactPageDiagnostic[];
}

export interface ReactPageFileState {
  fileId: string;
  fileName?: string | undefined;
  source: string;
  outline: ReactPageJsxNode[];
  selectedNodeId?: string | undefined;
  compile?: ReactPageCompileState | undefined;
  revision: number;
}

interface SourceWriterOptions {
  markDirty?: boolean | undefined;
}

type SourceWriter = (source: string, options?: SourceWriterOptions) => void;

const fileStates = new Map<string, ReactPageFileState>();
const sourceWriters = new Map<string, SourceWriter>();
const listeners = new Set<() => void>();
const EMPTY_STATE: ReactPageFileState = {
  fileId: '',
  source: '',
  outline: [],
  revision: 0,
};

function emitReactPageStateChange(): void {
  for (const listener of listeners) {
    listener();
  }
}

export function subscribeReactPageFiles(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getReactPageFileState(fileId: string | undefined): ReactPageFileState {
  if (!fileId) {
    return EMPTY_STATE;
  }
  const existing = fileStates.get(fileId);
  if (existing) {
    return existing;
  }
  const initialState = { ...EMPTY_STATE, fileId };
  fileStates.set(fileId, initialState);
  return initialState;
}

export function useReactPageFileState(fileId: string | undefined): ReactPageFileState {
  return useSyncExternalStore(
    subscribeReactPageFiles,
    () => getReactPageFileState(fileId),
    () => getReactPageFileState(fileId),
  );
}

export function updateReactPageFileState(args: {
  fileId: string;
  fileName?: string | undefined;
  source: string;
  compile?: ReactPageCompileState | undefined;
}): void {
  const previous = fileStates.get(args.fileId);
  const parsed = parseReactPageJsx(args.source);
  const selectedNodeId =
    previous?.selectedNodeId && findReactPageJsxNode(parsed.outline, previous.selectedNodeId)
      ? previous.selectedNodeId
      : parsed.outline[0]?.id;

  fileStates.set(args.fileId, {
    fileId: args.fileId,
    ...(args.fileName ? { fileName: args.fileName } : {}),
    source: args.source,
    outline: parsed.outline,
    ...(selectedNodeId ? { selectedNodeId } : {}),
    ...(args.compile ? { compile: args.compile } : {}),
    revision: (previous?.revision ?? 0) + 1,
  });
  emitReactPageStateChange();
}

export function registerReactPageSourceWriter(fileId: string, writer: SourceWriter): () => void {
  sourceWriters.set(fileId, writer);
  return () => {
    if (sourceWriters.get(fileId) === writer) {
      sourceWriters.delete(fileId);
    }
  };
}

function replaceReactPageSource(
  fileId: string,
  source: string,
  options?: SourceWriterOptions,
): void {
  const writer = sourceWriters.get(fileId);
  if (writer) {
    writer(source, options);
    return;
  }
  const previous = getReactPageFileState(fileId);
  updateReactPageFileState({
    fileId,
    fileName: previous.fileName,
    source,
    compile: previous.compile,
  });
}

export function selectReactPageNode(fileId: string | undefined, nodeId: string | undefined): void {
  if (!fileId) {
    return;
  }
  const previous = getReactPageFileState(fileId);
  if (!nodeId) {
    if (!previous.selectedNodeId) {
      return;
    }
    fileStates.set(fileId, {
      ...previous,
      selectedNodeId: undefined,
      revision: previous.revision + 1,
    });
    emitReactPageStateChange();
    return;
  }
  if (previous.selectedNodeId === nodeId) {
    return;
  }
  if (!findReactPageJsxNode(previous.outline, nodeId)) {
    return;
  }
  fileStates.set(fileId, {
    ...previous,
    selectedNodeId: nodeId,
    revision: previous.revision + 1,
  });
  emitReactPageStateChange();
}

export function patchReactPageSelectedProps(
  fileId: string | undefined,
  patch: Record<string, unknown>,
): void {
  if (!fileId) {
    return;
  }
  const state = getReactPageFileState(fileId);
  const result = applyReactPageJsxPropsPatch(
    state.source,
    state.outline,
    state.selectedNodeId,
    patch,
  );
  if (result.changed) {
    replaceReactPageSource(fileId, result.source, { markDirty: true });
  }
}

export function patchReactPageSelectedStyle(
  fileId: string | undefined,
  patch: Record<string, unknown>,
): void {
  if (!fileId) {
    return;
  }
  const state = getReactPageFileState(fileId);
  const selected = findReactPageJsxNode(state.outline, state.selectedNodeId);
  const nextStyle = {
    ...(selected?.style ?? {}),
    ...patch,
  };
  patchReactPageSelectedProps(fileId, { style: nextStyle });
}

export function patchReactPageSelectedChildren(
  fileId: string | undefined,
  children: unknown,
): void {
  if (!fileId) {
    return;
  }
  const state = getReactPageFileState(fileId);
  const result = applyReactPageJsxChildrenPatch(
    state.source,
    state.outline,
    state.selectedNodeId,
    children,
  );
  if (result.changed) {
    replaceReactPageSource(fileId, result.source, { markDirty: true });
  }
}

export function patchReactPageSelectedEvents(
  fileId: string | undefined,
  patch: Record<string, unknown>,
): void {
  if (!fileId) {
    return;
  }
  const state = getReactPageFileState(fileId);
  const result = applyReactPageJsxEventsPatch(
    state.source,
    state.outline,
    state.selectedNodeId,
    patch,
  );
  if (result.changed) {
    replaceReactPageSource(fileId, result.source, { markDirty: true });
  }
}

export function insertReactPageComponent(fileId: string | undefined, componentType: string): void {
  if (!fileId) {
    return;
  }
  const state = getReactPageFileState(fileId);
  const snippet = createReactPageComponentSnippet(componentType);
  const result = insertReactPageJsxSnippet(
    state.source,
    state.outline,
    state.selectedNodeId,
    snippet,
  );
  if (result.changed) {
    replaceReactPageSource(fileId, result.source, { markDirty: true });
  }
}
