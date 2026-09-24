import type { EditorDiagnostic } from '@shenbi/editor-plugin-api';
import {
  useDiagnosticStore,
  type DiagnosticFileProjection,
  type DiagnosticSummary,
} from '../store/diagnosticStore';

// Temporarily suppress static diagnostics in page/API editors. Validation and
// the diagnostic store remain available to non-visual consumers.
const hiddenFileTypes = new Set(['page', 'mobile', 'react-page', 'api']);

export function isDiagnosticPresentationEnabled(fileType?: string): boolean {
  return !fileType || !hiddenFileTypes.has(fileType);
}

export function getPresentedFileDiagnostics(fileId: string, fileType?: string): EditorDiagnostic[] {
  if (!isDiagnosticPresentationEnabled(fileType)) return [];
  return useDiagnosticStore
    .getState()
    .getFileDiagnostics(fileId)
    .filter((diagnostic) => isDiagnosticPresentationEnabled(diagnostic.file.type));
}

export function getPresentedFileProjection(
  fileId: string,
  fileType?: string,
): DiagnosticFileProjection {
  const projection = useDiagnosticStore.getState().getFileProjection(fileId);
  if (
    isDiagnosticPresentationEnabled(fileType) &&
    projection.diagnostics.every((item) => isDiagnosticPresentationEnabled(item.file.type))
  ) {
    return projection;
  }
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

export function getPresentedFileErrorCountMap(): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const diagnostic of useDiagnosticStore.getState().getAllDiagnostics()) {
    if (diagnostic.level === 'error' && isDiagnosticPresentationEnabled(diagnostic.file.type)) {
      counts[diagnostic.file.id] = (counts[diagnostic.file.id] ?? 0) + 1;
    }
  }
  return counts;
}

export function getPresentedDiagnosticSummary(): DiagnosticSummary {
  const summary: DiagnosticSummary = { errors: 0, warnings: 0, infos: 0, total: 0 };
  for (const diagnostic of useDiagnosticStore.getState().getAllDiagnostics()) {
    if (!isDiagnosticPresentationEnabled(diagnostic.file.type)) continue;
    summary.total += 1;
    if (diagnostic.level === 'error') summary.errors += 1;
    else if (diagnostic.level === 'warning') summary.warnings += 1;
    else summary.infos += 1;
  }
  return summary;
}
