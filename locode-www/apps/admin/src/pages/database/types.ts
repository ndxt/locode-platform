export type DatabaseRow = Record<string, unknown> & {
  serviceId?: string;
  serviceName?: string;
  serviceType?: string;
};

export type DatabaseSearch = {
  serviceName?: string;
  serviceType?: string;
  applicationId?: string;
};

export type TableRow = Record<string, unknown> & {
  tableId?: string;
  tableName?: string;
  tableLabelName?: string;
  tableType?: string;
  publishStatus?: string;
};

export type TableMetadataJson = Record<string, unknown> & {
  columns?: unknown[];
};

export type SelectedTablesProps = {
  tables: TableRow[];
};

export type DelTableFieldProps = {
  database: DatabaseRow;
  tables?: TableRow[];
  onOk?: () => void;
};

export type EditTableProps = {
  row: TableRow;
  onOk?: () => void;
};

export type GetTableProps = {
  database: DatabaseRow;
};

export type PublishTableProps = {
  database: DatabaseRow;
  row: TableRow;
  onOk?: () => void;
};

export type SetDatabaseProps = {
  row?: DatabaseRow;
  onOk: (row?: DatabaseRow) => void;
};

export type DatabaseParam = {
  key: string;
  value: string;
};

export type SetRollbackProps = {
  database: DatabaseRow;
  onOk?: () => void;
};

export type SetTableProps = {
  serviceId?: string;
  row?: TableRow;
  onOk?: () => void;
};

export type SetTableAttrProps = {
  database: DatabaseRow;
  tables?: TableRow[];
  onOk?: () => void;
};

export type SetTableFieldProps = {
  database: DatabaseRow;
  tables?: TableRow[];
  useBatch?: boolean;
  onOk?: () => void;
};

export type SetUrlProps = {
  onOk?: (url: string) => void;
};

export type DatabaseServiceTypeProps = {
  value?: unknown;
};

export type DatabaseOperationProps = {
  row?: DatabaseRow;
  isSA: boolean;
  onReload: () => Promise<void>;
  onRemove: (row: DatabaseRow) => Promise<void>;
};

export type TableTypeProps = {
  value?: unknown;
};

export type PublishStatusProps = {
  value?: unknown;
};

export type TableOperationProps = {
  row?: TableRow;
  database: DatabaseRow;
  onReload: () => Promise<void>;
  onRemove: (row: TableRow) => Promise<void>;
};
