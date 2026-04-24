export type ApplicationRow = {
  applicationId?: string;
  appName?: string;
  creator?: string;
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
  catalogCode?: string;
  catalogName?: string;
  [key: string]: unknown;
};

export type PullDispenseResourceType = '1' | '2';

export type PullDispenseProps = {
  app: ApplicationRow;
  resourceType: PullDispenseResourceType;
  disabledData?: string[];
  onOk?: () => void;
};

export type ResourceOption = {
  label: string;
  value: string;
  disabled?: boolean;
};

export type SetAppProps = {
  onOk?: () => void;
};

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
