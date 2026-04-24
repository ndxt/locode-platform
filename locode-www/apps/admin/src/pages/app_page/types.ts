import type { Key, ReactNode } from 'react';

export type AppPageRow = Record<string, unknown>;

export type ModuleRow = AppPageRow & {
  key?: string;
  label?: ReactNode;
  moduleId?: string;
  preModuleId?: string;
  children?: ModuleRow[];
};

export type PageRow = AppPageRow;

export type DdeRow = AppPageRow;

export type RecycleMode = 'page' | 'dde';

export type RecycleRow = AppPageRow;

export type VersionRow = AppPageRow;

export type FileNode = AppPageRow & {
  fileId?: string;
  fileName?: string;
  fileType?: string;
  folderId?: string;
  folderName?: string;
  readPower?: string;
  writePower?: string;
  versions?: number;
};

export type HelpNode = AppPageRow & {
  docId?: string;
  docTitle?: string;
  docFile?: string;
  parentDocId?: string;
  children?: HelpNode[];
};

export type MemberRow = AppPageRow & {
  userCode?: string;
  userName?: string;
  creator?: string;
  roleCode?: string;
};

export type RoleNode = {
  key: string;
  title: string;
  isLeaf: boolean;
};

export type ToolbarPanelRef = {
  open: () => void;
};

export type CopyChunkProps = {
  type: 'page' | 'dde';
  row: AppPageRow;
  onOk: () => void;
};

export type SetDdeProps = {
  row?: AppPageRow;
  onOk: () => void;
};

export type SetDdePowerProps = {
  row: AppPageRow;
  onOk?: () => void;
};

export type SetDdeScopeProps = {
  row?: AppPageRow;
  onOk: () => void;
};

export type SetModuleProps = {
  row?: ModuleRow;
  onOk?: () => void;
};

export type SetPageProps = {
  row?: AppPageRow;
  onOk: () => void;
};

export type ScopeOperationProps = {
  row?: AppPageRow;
  onReload: () => Promise<void>;
  onRemove: (row: AppPageRow) => Promise<void>;
};

export type ResourceNameProps = {
  value?: unknown;
};

export type PublishedProps<T extends AppPageRow = AppPageRow> = {
  row?: T;
};

export type TaskTypeProps = {
  value?: unknown;
  map: Record<string, string>;
};

export type LogLevelProps = {
  value?: unknown;
  map: Record<string, { dataValue?: string; color?: string }>;
};

export type DdeOperationProps = {
  row?: DdeRow;
  onPublish: (row: DdeRow) => Promise<void>;
  onRemove: (row: DdeRow) => Promise<void>;
  onReload: () => Promise<void>;
};

export type PageOperationProps = {
  row?: PageRow;
  onPublish: (row: PageRow) => Promise<void>;
  onRemove: (row: PageRow) => Promise<void>;
  onReload: () => Promise<void>;
};

export type RecycleOperationProps = {
  row?: RecycleRow;
  onRecover: (row: RecycleRow) => Promise<void>;
  onRemove: (row: RecycleRow) => Promise<void>;
};

export type ImportAppProps = {
  onOk?: () => void;
};

export type SetCodeProps = {
  title: string;
  value?: string;
  onOk: (value: string) => void;
};

export type SetVersionProps = {
  onOk: () => void;
};

export type UploadVersionProps = {
  onOk: () => void;
};

export type DispensePayload = {
  resourceId?: unknown;
  resourceType: string;
  reload: () => Promise<void>;
};

export type DatabaseSettingProps = {
  onDispense: (payload: DispensePayload) => void;
};

export type ServiceTypeProps = {
  value?: unknown;
  map: Record<string, string>;
};

export type DatabaseOperationProps = {
  row?: AppPageRow;
  onReload: () => Promise<void>;
};

export type MergeStatusProps = {
  value?: unknown;
};

export type VersionOperationProps = {
  row?: VersionRow;
  applicationId: string;
  onReload: () => Promise<void>;
};

export type GetFileDetailProps = {
  row: FileNode;
  path?: FileNode[];
};

export type SetFolderProps = {
  row?: FileNode;
  path?: FileNode[];
  onOk?: () => void;
};

export type SetHelpProps = {
  row?: HelpNode;
  parent?: HelpNode;
  treeData?: HelpNode[];
  onOk?: () => void;
};

export type SetMemberProps = {
  disabledOption?: unknown[];
  onOk?: () => void;
};

export type UploadFileProps = {
  path?: FileNode[];
  onOk?: () => void;
};

export type FileIconProps = {
  row: FileNode;
};

export type TreeKeyList = Key[];
