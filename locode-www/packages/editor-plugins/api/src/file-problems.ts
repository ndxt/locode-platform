import type { ValidationIssue } from '@shenbi/schema';

export type FileProblemsStatus = 'ready' | 'checking' | 'incomplete' | 'failed' | 'stale';

/** Transport enrichment of the existing issue, never a separate validation rule. */
export interface FileProblem extends ValidationIssue {
  message?: string | undefined;
  /** Additional explanations already present in the native report. */
  details?: readonly string[] | undefined;
  /** Related native objects/files; localPath is a pointer within that object/file. */
  related?: readonly { kind: string; id: string; localPath?: string | undefined }[] | undefined;
  origin?:
    | {
        fileId?: string | undefined;
        path?: string | undefined;
        resourceId?: string | undefined;
        resourceName?: string | undefined;
        tableName?: string | undefined;
        tableLabelName?: string | undefined;
        unsaved?: boolean | undefined;
      }
    | undefined;
}

/** Domain-owned current UI report. Absence/checking/failure must not look like an empty success. */
export interface FileProblemsReport {
  status: FileProblemsStatus;
  issues: readonly FileProblem[];
  /** Changes whenever the content, report or its domain freshness changes. Not a write token. */
  revision: string;
  /** Compact report state/provenance; do not include full document bodies or duplicate issues. */
  details?: Record<string, unknown> | undefined;
}

/** Internal host command; the AI adapter resolves the public path to the actual workspace node. */
export interface ReadFileProblemsRequest {
  fileId: string;
  offset?: number | undefined;
  limit?: number | undefined;
  reportVersion?: string | undefined;
  signal?: AbortSignal | undefined;
}

export interface FileProblemsPage {
  file: { id: string; path: string; type: string; name?: string | undefined };
  status: FileProblemsStatus;
  /** Editor dirty-state provenance; saved does not certify native persistence or readback. */
  source: 'working' | 'saved';
  /** Report identity only. Never substitute it for an editor/VFS save revision. */
  reportVersion: string;
  issues: readonly FileProblem[];
  total: number;
  offset: number;
  nextOffset?: number | undefined;
  hasMore: boolean;
  /** True only when the native report is ready and this response reaches the final page. */
  complete: boolean;
  opened: boolean;
  activated: boolean;
  details?: Record<string, unknown> | undefined;
}
