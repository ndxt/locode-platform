import './style.css';

export { DocumentsShell } from './DocumentsShell';
export { createDocumentsApiClient, loadDocumentsAccess } from './api';
export type {
  CreateDraft,
  DocumentNode,
  DocumentsAccess,
  DocumentsApiClientOptions,
  DocumentsApiRecord,
  DocumentsBackendRequestOptions,
  DocumentsBackendService,
  DocumentsHeaderProps,
  DocumentsHeaderUser,
  DocumentsRequestExecutor,
  DocumentsShellProps,
  DocumentsTreeNode,
  DocumentsTreeDropInfo,
  LocodeClientAdapter,
} from './types';
