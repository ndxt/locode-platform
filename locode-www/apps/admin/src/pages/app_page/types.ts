import type { MenuProps } from 'antd';
import type { Key, ReactNode } from 'react';
import type { FormItemConfig } from '@/components/types';

export type AppPageRow = Record<string, unknown>;

export type SelectOption = {
  value: string;
  label: string;
};

export type UploadOk = (file: AppPageRow) => void;

export type ModuleItemParams = {
  appInfo: AppPageRow;
  moduleId?: unknown;
};

export type CopyChunkItemParams = {
  code: string;
  name: string;
  title: string;
};

export type UploadItemParams = {
  applicationId?: unknown;
  uploadOk: UploadOk;
};

export type UploadFileItemParams = {
  libraryId?: unknown;
  parentFolder?: unknown;
  uploadOk: UploadOk;
};

export type ModuleRow = AppPageRow & {
  key?: string;
  icon?: ReactNode;
  label?: ReactNode;
  moduleId?: string;
  preModuleId?: string;
  children?: ModuleRow[];
  onTitleClick?: (info: { domEvent: { stopPropagation?: () => void } }) => void;
};

export type AppPageMenuItems = NonNullable<MenuProps['items']>;

export type PageRow = AppPageRow;

export type DdeRow = AppPageRow;

export type FlowRow = AppPageRow;

export type FlowParamType = 'variable' | 'stage' | 'role' | 'organize';

export type FlowParamSection = 'variables' | 'stages' | 'flowRoleUsers' | 'flowOrganizes';

export type FlowParamListKey = 'listVariables' | 'listStages' | 'listRoles' | 'listOrganizes';

export type FlowStateMap = Record<string, { dataValue?: string; color?: string }>;

export type FlowInstanceFormData = AppPageRow & {
  variables: Record<string, unknown>;
  stages: Record<string, unknown>;
  flowRoleUsers: Record<string, unknown>;
  flowOrganizes: Record<string, unknown>;
};

export type FlowParamLists = Record<FlowParamListKey, AppPageRow[]>;

export type FlowParamMode = {
  title: string;
  labelCol: { span: number };
  items: FormItemConfig[];
  add: (data: AppPageRow) => Promise<unknown>;
  set: (data: AppPageRow) => Promise<unknown>;
};

export type DevelopMode = 'page' | 'dde' | 'flow';

export type RecycleMode = 'page' | 'dde' | 'flow';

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
  authDesc?: string;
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
  type: 'page' | 'dde' | 'flow';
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

export type SetFlowProps = {
  row?: FlowRow;
  onOk: () => void;
};

export type SetFlowParamsProps = {
  type: FlowParamType;
  row?: AppPageRow;
  onOk: () => void;
};

export type SetFlowInstanceProps = {
  parent: FlowRow;
  userOptions?: AppPageRow[];
  onOk: () => void;
};

export type GetFlowInstanceProps = {
  row: FlowRow;
};

export type GetFlowVersionProps = {
  row: FlowRow;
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

export type FlowOperationProps = {
  row?: FlowRow;
  onEnable: (row: FlowRow) => Promise<void>;
  onDisable: (row: FlowRow) => Promise<void>;
  onPublish: (row: FlowRow) => Promise<void>;
  onRemove: (row: FlowRow) => Promise<void>;
  onReload: () => Promise<void>;
};

export type FlowParamOperationProps = {
  row?: AppPageRow;
  type: FlowParamType;
  onReload: (type: FlowParamType) => Promise<void>;
  onRemove: (type: FlowParamType, row: AppPageRow) => Promise<void>;
};

export type FlowInstanceOperationProps = {
  row?: AppPageRow;
  onSuspend: (row: AppPageRow) => Promise<void>;
  onActivate: (row: AppPageRow) => Promise<void>;
  onStop: (row: AppPageRow) => Promise<void>;
  onRestart: (row: AppPageRow) => Promise<void>;
  onRemove: (row: AppPageRow) => Promise<void>;
};

export type FlowStateProps = {
  value?: unknown;
  map: FlowStateMap;
};

export type FlowClassProps = {
  value?: unknown;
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
  use?: boolean;
  value?: string;
  language?: string;
  onOk: (value: string) => void;
};

export type CodeSwitchProps = {
  checked?: boolean;
  title: string;
  value?: string;
  language: string;
  onChange?: (checked: boolean) => void;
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

export type ResourceSettingProps = {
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

export type DictOperationProps = {
  row?: AppPageRow;
  onReload: () => Promise<void>;
};

export type CatalogTypeProps = {
  value?: unknown;
};

export type RuleTypeProps = {
  value?: unknown;
  map: Record<string, string>;
};

export type RuleOperationProps = {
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

export type SettingRoleOperationProps = {
  row?: AppPageRow;
  app: Record<string, unknown>;
  onReload: () => Promise<void>;
  onRemove: (row: AppPageRow) => Promise<void>;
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
