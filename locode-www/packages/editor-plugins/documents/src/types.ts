import type { DataNode, TreeProps } from 'antd/es/tree';
import type { ReactNode } from 'react';

export interface DocumentsBackendRequestOptions {
  method?: string;
  query?: Record<string, unknown>;
  body?: unknown;
}

export interface DocumentsBackendService {
  applicationId?: string | undefined;
  topUnit?: string | undefined;
  userCode?: string | undefined;
  request: <T>(path: string, options?: DocumentsBackendRequestOptions) => Promise<T>;
}

export type DocumentsRequestExecutor = <T>(
  path: string,
  options?: DocumentsBackendRequestOptions,
) => Promise<T>;

/** Adapter that wraps a LocodeApiClient into the Documents backend request format. */
export interface LocodeClientAdapter {
  request: <T>(
    path: string,
    options?: { method?: string; query?: Record<string, unknown>; body?: unknown },
  ) => Promise<T>;
}

export interface DocumentNode {
  id: string;
  applicationId: string;
  parentId?: string | null | undefined;
  name: string;
  sortOrder: number;
  content?: string | undefined;
  updatedAt?: string | number | undefined;
  children?: DocumentNode[] | undefined;
}

export interface DocumentsHeaderUser {
  avatarUrl?: string | undefined;
  displayName?: string | undefined;
}

export interface DocumentsHeaderProps {
  status?: 'checking' | 'authenticated' | 'unauthenticated' | undefined;
  user?: DocumentsHeaderUser | undefined;
  onLogin: () => void;
  onLogout?: (() => Promise<void> | void) | undefined;
  logoSrc?: string | undefined;
  applicationId?: string | undefined;
  applicationName?: string | undefined;
}

export interface DocumentsApiClientOptions {
  applicationId?: string | undefined;
  topUnit?: string | undefined;
  request?: DocumentsRequestExecutor | undefined;
}

export interface DocumentsPageProps {
  applicationId?: string | undefined;
  applicationName?: string | undefined;
  initialDocumentId?: string | undefined;
  editable?: boolean | undefined;
  backend?: DocumentsBackendService | undefined;
}

export interface DocumentsShellProps extends DocumentsPageProps, DocumentsHeaderProps {
  className?: string | undefined;
  /** Convenience: pass a LocodeClientAdapter instead of building backend manually. */
  clientAdapter?: LocodeClientAdapter | undefined;
  /** Convenience: top unit code for the backend service. */
  topUnit?: string | undefined;
  /** Convenience: user code for the backend service. */
  userCode?: string | undefined;
}

export interface CreateDocumentsPluginOptions {
  applicationId?: string | undefined;
  topUnit?: string | undefined;
}

export interface DocumentsApiRecord extends Record<string, unknown> {
  id?: string;
  docId?: string;
  applicationId?: string;
  parentId?: string | null;
  parentDocId?: string | null;
  preDocId?: string | null;
  name?: string;
  title?: string;
  docTitle?: string;
  sortOrder?: number | string;
  order?: number | string;
  docOrder?: number | string;
  content?: string;
  body?: string;
  markdown?: string;
  docFile?: string;
  updatedAt?: string | number;
  lastUpdateTime?: string | number;
  children?: unknown;
  rows?: unknown;
  list?: unknown;
  data?: unknown;
}

export interface DocumentsTreeNode extends DocumentNode {
  key: string;
  title?: ReactNode;
  children?: DocumentsTreeNode[] | undefined;
  isDraft?: boolean | undefined;
  isEditing?: boolean | undefined;
}

export interface CreateDraft {
  parentId: string | null;
}

export type DocumentsTreeDropInfo = {
  dragNode: Parameters<NonNullable<TreeProps<DataNode>['onDrop']>>[0]['dragNode'];
  node: Parameters<NonNullable<TreeProps<DataNode>['onDrop']>>[0]['node'] & {
    parentId?: string | null;
  };
  dropPosition: Parameters<NonNullable<TreeProps<DataNode>['onDrop']>>[0]['dropPosition'];
  dropToGap: Parameters<NonNullable<TreeProps<DataNode>['onDrop']>>[0]['dropToGap'];
};
