export type ApplicationRow = {
  applicationId?: string;
  appName?: string;
  creator?: string;
  creatorName?: string;
  createTime?: string;
  projectManager?: string;
  projectManagerName?: string;
  managerName?: string;
  topUnit?: string;
  logoFileId?: string;
  [key: string]: unknown;
};

export type ApplicationSearch = {
  appName?: string;
};

export type AppResourceRow = {
  applicationId?: string;
  resourceId?: string;
  serviceId?: string;
  serviceName?: string;
  serviceType?: string;
  catalogCode?: string;
  catalogName?: string;
  [key: string]: unknown;
};

export type PullDispenseResourceType = '1' | '2' | '3';

export type PullDispenseProps = {
  app: ApplicationRow;
  resourceType: PullDispenseResourceType;
  disabledData?: string[];
  onOk?: () => void;
};

export type PullDispenseFormData = {
  applicationId?: string | undefined;
  appName?: string | undefined;
  resourceId?: string;
  resourceType?: PullDispenseResourceType;
  [key: string]: unknown;
};

export type SetAppProps = {
  onOk?: () => void;
};

export type SetAppFormData = Record<string, unknown>;

export type UploadOkPayload = {
  fileId?: unknown;
  [key: string]: unknown;
};

export type UploadOk = (file: UploadOkPayload) => void;

export type SetDispenseProps = {
  app: ApplicationRow;
  onOk?: () => void;
};

export type UnlockOperationProps = {
  row?: AppResourceRow;
  nameKey: keyof AppResourceRow;
  titlePrefix: string;
  onUnlock: (row: AppResourceRow) => Promise<void>;
};

export type DispenseAction = {
  resourceId?: unknown;
  resourceType: PullDispenseResourceType;
  reload: () => Promise<void>;
};

export type CreatorEditorProps = {
  value?: unknown;
  disabled?: boolean;
  disabledOption?: unknown[];
  loading?: boolean;
  onChange?: (value: unknown) => void;
  onSave: () => void;
};

export type ServiceTypeCellProps = {
  value?: unknown;
};

export type AppApiPayload<T = unknown> = {
  code?: number;
  data?: T;
  message?: string;
};
