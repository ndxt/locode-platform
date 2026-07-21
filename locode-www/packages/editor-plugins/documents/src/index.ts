import './style.css';

export { DocumentsShell, DocumentsPage } from './DocumentsShell';
export { createDocumentsApiClient } from './api';
export { createDocumentsPlugin } from './plugin';
export type {
  CreateDocumentsPluginOptions,
  CreateDraft,
  DocumentNode,
  DocumentsApiClientOptions,
  DocumentsApiRecord,
  DocumentsBackendRequestOptions,
  DocumentsBackendService,
  DocumentsHeaderProps,
  DocumentsHeaderUser,
  DocumentsPageProps,
  DocumentsRequestExecutor,
  DocumentsShellProps,
  DocumentsTreeNode,
  DocumentsTreeDropInfo,
  LocodeClientAdapter,
} from './types';
