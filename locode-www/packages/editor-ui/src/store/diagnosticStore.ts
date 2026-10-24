import { create } from 'zustand';
import { pointerSegments, type ValidationIssue } from '@shenbi/schema';
import { formatValidationIssue } from '../diagnostics/validation-message';

interface DiagnosticFileState {
  providers: Record<string, ValidationIssue[]>;
  updatedAt: number;
  status: 'checking' | 'ready' | 'error';
  revision?: string | undefined;
  inputVersion?: string | undefined;
}

export interface DiagnosticSummary {
  errors: number;
  warnings: number;
  infos: number;
  total: number;
}

export interface DiagnosticFileProjection {
  fileId: string;
  diagnostics: ValidationIssue[];
  fileIssueCount: number;
  methodIssueCount: Record<string, number>;
  actionIssueCount: Record<string, Record<string, number>>;
  fieldIssueCount: Record<string, Record<string, Record<string, number>>>;
  fieldFirstMessage: Record<string, Record<string, Record<string, string>>>;
  firstActionPathByMethod: Record<string, string>;
  nodeIssueCount: Record<string, number>;
  nodeFirstMessage: Record<string, string>;
}

interface DiagnosticStoreState {
  files: Record<string, DiagnosticFileState>;
  replaceFileDiagnostics: (
    fileId: string,
    providers: Record<string, ValidationIssue[]>,
    revision?: string,
    inputVersion?: string,
  ) => void;
  setFileStatus: (fileId: string, status: DiagnosticFileState['status']) => void;
  clearFileDiagnostics: (fileId: string) => void;
  clearAllDiagnostics: () => void;
  getFileDiagnostics: (fileId: string) => ValidationIssue[];
  getAllDiagnostics: () => ValidationIssue[];
  getSummary: () => DiagnosticSummary;
  getFileProjection: (fileId: string) => DiagnosticFileProjection;
  getFileIssueCountMap: () => Record<string, number>;
}

const rank = { error: 0, warning: 1, info: 2 };
function fileIssues(file?: DiagnosticFileState): ValidationIssue[] {
  return Object.values(file?.providers ?? {})
    .flat()
    .sort((a, b) => rank[a.level] - rank[b.level]);
}

function project(fileId: string, issues: ValidationIssue[]): DiagnosticFileProjection {
  const result: DiagnosticFileProjection = {
    fileId,
    diagnostics: issues,
    fileIssueCount: 0,
    methodIssueCount: {},
    actionIssueCount: {},
    fieldIssueCount: {},
    fieldFirstMessage: {},
    firstActionPathByMethod: {},
    nodeIssueCount: {},
    nodeFirstMessage: {},
  };
  for (const issue of issues) {
    result.fileIssueCount += 1;
    const parts = pointerSegments(issue.target.path);
    const message = formatValidationIssue(issue);
    const keys = new Set<string>();
    if (parts[0] === 'body' || parts[0] === 'dialogs') {
      const boundary = parts.findIndex((part) => ['props', 'events', 'if', 'show'].includes(part));
      keys.add(parts.slice(0, boundary < 0 ? parts.length : boundary).join('.'));
    } else if (issue.target.nodeId) keys.add(issue.target.nodeId);
    for (const nodeId of keys) {
      result.nodeIssueCount[nodeId] = (result.nodeIssueCount[nodeId] ?? 0) + 1;
      result.nodeFirstMessage[nodeId] ??= message;
    }
    if (parts[0] !== 'methods' || !parts[1]) continue;
    const method = parts[1];
    result.methodIssueCount[method] = (result.methodIssueCount[method] ?? 0) + 1;
    if (parts[2] !== 'body' || !parts[3]) continue;
    const field = issue.target.fieldKey ?? parts.at(-1)!;
    const actionParts = parts.slice(3);
    if (actionParts.at(-1) === field) actionParts.pop();
    const action = actionParts.join('.');
    (result.actionIssueCount[method] ??= {})[action] =
      (result.actionIssueCount[method]?.[action] ?? 0) + 1;
    result.firstActionPathByMethod[method] ??= action;
    const fields = ((result.fieldIssueCount[method] ??= {})[action] ??= {});
    fields[field] = (fields[field] ?? 0) + 1;
    ((result.fieldFirstMessage[method] ??= {})[action] ??= {})[field] ??= message;
  }
  return result;
}

export const useDiagnosticStore = create<DiagnosticStoreState>((set, get) => ({
  files: {},
  replaceFileDiagnostics: (fileId, providers, revision, inputVersion) =>
    set((state) => ({
      files: {
        ...state.files,
        [fileId]: { providers, revision, inputVersion, status: 'ready', updatedAt: Date.now() },
      },
    })),
  setFileStatus: (fileId, status) =>
    set((state) => ({
      files: {
        ...state.files,
        [fileId]: {
          ...state.files[fileId],
          providers: state.files[fileId]?.providers ?? {},
          status,
          updatedAt: Date.now(),
        },
      },
    })),
  clearFileDiagnostics: (fileId) =>
    set((state) => {
      const files = { ...state.files };
      delete files[fileId];
      return { files };
    }),
  clearAllDiagnostics: () => set({ files: {} }),
  getFileDiagnostics: (fileId) => fileIssues(get().files[fileId]),
  getAllDiagnostics: () => Object.values(get().files).flatMap(fileIssues),
  getSummary: () => {
    const issues = get().getAllDiagnostics();
    return {
      errors: issues.filter((i) => i.level === 'error').length,
      warnings: issues.filter((i) => i.level === 'warning').length,
      infos: issues.filter((i) => i.level === 'info').length,
      total: issues.length,
    };
  },
  getFileProjection: (fileId) => project(fileId, get().getFileDiagnostics(fileId)),
  getFileIssueCountMap: () =>
    Object.fromEntries(
      Object.keys(get().files)
        .map((id) => [id, get().getFileProjection(id).fileIssueCount])
        .filter(([, count]) => Number(count) > 0),
    ),
}));
