import { create } from 'zustand';
import type { EditorDiagnostic, EditorDiagnosticAnchor } from '@shenbi/editor-plugin-api';

interface DiagnosticProviderState {
  diagnostics: EditorDiagnostic[];
  updatedAt: number;
}

interface DiagnosticFileState {
  providers: Record<string, DiagnosticProviderState>;
  updatedAt: number;
}

export interface DiagnosticSummary {
  errors: number;
  warnings: number;
  infos: number;
  total: number;
}

export interface DiagnosticFileProjection {
  fileId: string;
  diagnostics: EditorDiagnostic[];
  fileErrorCount: number;
  methodErrorCount: Record<string, number>;
  actionErrorCount: Record<string, Record<string, number>>;
  fieldErrorCount: Record<string, Record<string, Record<string, number>>>;
  fieldFirstMessage: Record<string, Record<string, Record<string, string>>>;
  firstActionPathByMethod: Record<string, string>;
  nodeErrorCount: Record<string, number>;
  nodeFirstMessage: Record<string, string>;
  hasComponentErrors: boolean;
}

interface DiagnosticStoreState {
  files: Record<string, DiagnosticFileState>;
  replaceFileDiagnostics: (
    fileId: string,
    providerDiagnostics: Record<string, EditorDiagnostic[]>,
  ) => void;
  clearFileDiagnostics: (fileId: string) => void;
  clearAllDiagnostics: () => void;
  getFileDiagnostics: (fileId: string) => EditorDiagnostic[];
  getAllDiagnostics: () => EditorDiagnostic[];
  getSummary: () => DiagnosticSummary;
  getFileProjection: (fileId: string) => DiagnosticFileProjection;
  getFileErrorCountMap: () => Record<string, number>;
}

const levelRank: Record<EditorDiagnostic['level'], number> = {
  error: 0,
  warning: 1,
  info: 2,
};

function sortDiagnostics(input: EditorDiagnostic[]): EditorDiagnostic[] {
  return input.slice().sort((left, right) => {
    const levelDiff = levelRank[left.level] - levelRank[right.level];
    if (levelDiff !== 0) {
      return levelDiff;
    }
    const fileDiff = left.file.id.localeCompare(right.file.id);
    if (fileDiff !== 0) {
      return fileDiff;
    }
    const pathDiff = (left.schemaPath ?? '').localeCompare(right.schemaPath ?? '');
    if (pathDiff !== 0) {
      return pathDiff;
    }
    return left.id.localeCompare(right.id);
  });
}

function mergeFileDiagnostics(fileState: DiagnosticFileState | undefined): EditorDiagnostic[] {
  if (!fileState) {
    return [];
  }
  const deduped = new Map<string, EditorDiagnostic>();
  for (const providerState of Object.values(fileState.providers)) {
    for (const diagnostic of providerState.diagnostics) {
      deduped.set(diagnostic.id, diagnostic);
    }
  }
  return sortDiagnostics([...deduped.values()]);
}

function buildSummary(diagnostics: EditorDiagnostic[]): DiagnosticSummary {
  const summary: DiagnosticSummary = {
    errors: 0,
    warnings: 0,
    infos: 0,
    total: diagnostics.length,
  };
  for (const diagnostic of diagnostics) {
    if (diagnostic.level === 'error') {
      summary.errors += 1;
      continue;
    }
    if (diagnostic.level === 'warning') {
      summary.warnings += 1;
      continue;
    }
    summary.infos += 1;
  }
  return summary;
}

function parseMethodAnchorFromSchemaPath(
  schemaPath: string,
  fileId: string,
): EditorDiagnosticAnchor | undefined {
  const match = schemaPath.match(/^methods\.([^.]+)\.body(.*)$/);
  if (!match) {
    return undefined;
  }
  const methodKey = match[1]?.trim();
  if (!methodKey) {
    return undefined;
  }

  let cursor = match[2] ?? '';
  const actionParts: string[] = [];

  while (cursor.length > 0) {
    const indexMatch = cursor.match(/^\[(\d+)\]/);
    if (indexMatch) {
      actionParts.push(indexMatch[1]!);
      cursor = cursor.slice(indexMatch[0].length);
      continue;
    }

    const chainMatch = cursor.match(/^\.([A-Za-z_$][\w$]*)\[(\d+)\]/);
    if (chainMatch) {
      actionParts.push(chainMatch[1]!, chainMatch[2]!);
      cursor = cursor.slice(chainMatch[0].length);
      continue;
    }

    break;
  }

  const fieldMatch = cursor.match(/^\.([A-Za-z_$][\w$]*)/);
  const fieldKey = fieldMatch?.[1]?.trim();
  const actionPath = actionParts.length > 0 ? actionParts.join('.') : undefined;

  return {
    fileId,
    methodKey,
    ...(actionPath ? { actionPath } : {}),
    ...(fieldKey ? { fieldKey } : {}),
  };
}

function resolveDiagnosticAnchor(diagnostic: EditorDiagnostic): EditorDiagnosticAnchor | undefined {
  if (diagnostic.anchors) {
    return {
      fileId: diagnostic.anchors.fileId ?? diagnostic.file.id,
      ...(diagnostic.anchors.methodKey ? { methodKey: diagnostic.anchors.methodKey } : {}),
      ...(diagnostic.anchors.actionPath ? { actionPath: diagnostic.anchors.actionPath } : {}),
      ...(diagnostic.anchors.fieldKey ? { fieldKey: diagnostic.anchors.fieldKey } : {}),
      ...(diagnostic.anchors.nodeId ? { nodeId: diagnostic.anchors.nodeId } : {}),
    };
  }
  if (!diagnostic.schemaPath) {
    return undefined;
  }
  return parseMethodAnchorFromSchemaPath(diagnostic.schemaPath, diagnostic.file.id);
}

function actionPathToSegments(actionPath: string): Array<number | string> {
  return actionPath
    .split('.')
    .map((segment) => segment.trim())
    .filter(Boolean)
    .map((segment) => {
      const asNumber = Number(segment);
      return Number.isInteger(asNumber) ? asNumber : segment;
    });
}

function compareActionPath(left: string, right: string): number {
  const leftSegments = actionPathToSegments(left);
  const rightSegments = actionPathToSegments(right);
  const maxLength = Math.max(leftSegments.length, rightSegments.length);

  for (let index = 0; index < maxLength; index += 1) {
    const leftSegment = leftSegments[index];
    const rightSegment = rightSegments[index];
    if (leftSegment == null) {
      return -1;
    }
    if (rightSegment == null) {
      return 1;
    }
    if (typeof leftSegment === 'number' && typeof rightSegment === 'number') {
      if (leftSegment !== rightSegment) {
        return leftSegment - rightSegment;
      }
      continue;
    }
    const diff = String(leftSegment).localeCompare(String(rightSegment));
    if (diff !== 0) {
      return diff;
    }
  }

  return 0;
}

function buildFileProjection(
  fileId: string,
  diagnostics: EditorDiagnostic[],
): DiagnosticFileProjection {
  const methodErrorCount: Record<string, number> = {};
  const actionErrorCount: Record<string, Record<string, number>> = {};
  const fieldErrorCount: Record<string, Record<string, Record<string, number>>> = {};
  const fieldFirstMessage: Record<string, Record<string, Record<string, string>>> = {};
  const firstActionPathByMethod: Record<string, string> = {};
  const nodeErrorCount: Record<string, number> = {};
  const nodeFirstMessage: Record<string, string> = {};

  let fileErrorCount = 0;
  let hasComponentErrors = false;

  for (const diagnostic of diagnostics) {
    if (diagnostic.level !== 'error') {
      continue;
    }

    fileErrorCount += 1;
    const anchor = resolveDiagnosticAnchor(diagnostic);
    
    if (anchor?.nodeId) {
      const nodeId = anchor.nodeId;
      nodeErrorCount[nodeId] = (nodeErrorCount[nodeId] ?? 0) + 1;
      if (!nodeFirstMessage[nodeId]) {
        nodeFirstMessage[nodeId] = diagnostic.message;
      }
      hasComponentErrors = true;
    }

    if (!anchor?.methodKey) {
      continue;
    }

    const methodKey = anchor.methodKey;
    methodErrorCount[methodKey] = (methodErrorCount[methodKey] ?? 0) + 1;

    if (!anchor.actionPath) {
      continue;
    }

    const currentFirstActionPath = firstActionPathByMethod[methodKey];
    if (!currentFirstActionPath || compareActionPath(anchor.actionPath, currentFirstActionPath) < 0) {
      firstActionPathByMethod[methodKey] = anchor.actionPath;
    }

    if (!actionErrorCount[methodKey]) {
      actionErrorCount[methodKey] = {};
    }
    actionErrorCount[methodKey][anchor.actionPath] =
      (actionErrorCount[methodKey][anchor.actionPath] ?? 0) + 1;

    if (!anchor.fieldKey) {
      continue;
    }

    if (!fieldErrorCount[methodKey]) {
      fieldErrorCount[methodKey] = {};
    }
    if (!fieldErrorCount[methodKey][anchor.actionPath]) {
      fieldErrorCount[methodKey][anchor.actionPath] = {};
    }
    const methodFieldErrorCount = fieldErrorCount[methodKey]!;
    const actionFieldErrorCount = methodFieldErrorCount[anchor.actionPath]!;
    actionFieldErrorCount[anchor.fieldKey] =
      (actionFieldErrorCount[anchor.fieldKey] ?? 0) + 1;

    if (!fieldFirstMessage[methodKey]) {
      fieldFirstMessage[methodKey] = {};
    }
    if (!fieldFirstMessage[methodKey][anchor.actionPath]) {
      fieldFirstMessage[methodKey][anchor.actionPath] = {};
    }
    const methodFieldMessages = fieldFirstMessage[methodKey]!;
    const actionFieldMessages = methodFieldMessages[anchor.actionPath]!;
    if (!actionFieldMessages[anchor.fieldKey]) {
      actionFieldMessages[anchor.fieldKey] = diagnostic.message;
    }
  }

  return {
    fileId,
    diagnostics,
    fileErrorCount,
    methodErrorCount,
    actionErrorCount,
    fieldErrorCount,
    fieldFirstMessage,
    firstActionPathByMethod,
    nodeErrorCount,
    nodeFirstMessage,
    hasComponentErrors,
  };
}

function createEmptyFileProjection(fileId: string): DiagnosticFileProjection {
  return {
    fileId,
    diagnostics: [],
    fileErrorCount: 0,
    methodErrorCount: {},
    actionErrorCount: {},
    fieldErrorCount: {},
    fieldFirstMessage: {},
    firstActionPathByMethod: {},
    nodeErrorCount: {},
    nodeFirstMessage: {},
    hasComponentErrors: false,
  };
}

export const useDiagnosticStore = create<DiagnosticStoreState>((set, get) => ({
  files: {},
  replaceFileDiagnostics: (fileId, providerDiagnostics) => set((state) => {
    const providerEntries = Object.entries(providerDiagnostics);
    if (providerEntries.length === 0) {
      if (!state.files[fileId]) {
        return state;
      }
      const nextFiles = { ...state.files };
      delete nextFiles[fileId];
      return { files: nextFiles };
    }

    const now = Date.now();
    const providers: Record<string, DiagnosticProviderState> = {};
    for (const [providerId, diagnostics] of providerEntries) {
      providers[providerId] = {
        diagnostics: sortDiagnostics(diagnostics ?? []),
        updatedAt: now,
      };
    }

    return {
      files: {
        ...state.files,
        [fileId]: {
          providers,
          updatedAt: now,
        },
      },
    };
  }),
  clearFileDiagnostics: (fileId) => set((state) => {
    if (!state.files[fileId]) {
      return state;
    }
    const nextFiles = { ...state.files };
    delete nextFiles[fileId];
    return { files: nextFiles };
  }),
  clearAllDiagnostics: () => set({ files: {} }),
  getFileDiagnostics: (fileId) => {
    const fileState = get().files[fileId];
    return mergeFileDiagnostics(fileState);
  },
  getAllDiagnostics: () => {
    const allDiagnostics: EditorDiagnostic[] = [];
    for (const fileState of Object.values(get().files)) {
      allDiagnostics.push(...mergeFileDiagnostics(fileState));
    }
    return sortDiagnostics(allDiagnostics);
  },
  getSummary: () => buildSummary(get().getAllDiagnostics()),
  getFileProjection: (fileId) => {
    if (!fileId) {
      return createEmptyFileProjection(fileId);
    }
    const diagnostics = get().getFileDiagnostics(fileId);
    if (diagnostics.length === 0) {
      return createEmptyFileProjection(fileId);
    }
    return buildFileProjection(fileId, diagnostics);
  },
  getFileErrorCountMap: () => {
    const output: Record<string, number> = {};
    for (const fileId of Object.keys(get().files)) {
      const projection = get().getFileProjection(fileId);
      if (projection.fileErrorCount > 0) {
        output[fileId] = projection.fileErrorCount;
      }
    }
    return output;
  },
}));
