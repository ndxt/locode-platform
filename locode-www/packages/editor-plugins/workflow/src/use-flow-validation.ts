import { useMemo } from 'react';
import { useDiagnosticStore } from '@shenbi/editor-ui';
import type { ValidationIssue } from '@shenbi/schema';

/** Read the host's current report. Components never run definition checks themselves. */
export function useFlowValidationIssues(fileId: string | undefined): ValidationIssue[] {
  const files = useDiagnosticStore((state) => state.files);
  return useMemo(
    () => (fileId ? useDiagnosticStore.getState().getFileDiagnostics(fileId) : []),
    [fileId, files],
  );
}
