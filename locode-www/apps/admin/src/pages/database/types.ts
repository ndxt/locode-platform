import type { MenuProps } from 'antd';
import type { FormRef, TableChildProps } from '@/components';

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

export type MetadataRecord = Record<string, any>;

export type MetadataColumn = MetadataRecord & {
  index?: number;
  key?: number;
  columnName?: string;
  fieldLabelName?: string;
  fieldType?: string;
  maxLength?: string | number;
  mandatory?: boolean;
  primaryKey?: boolean;
  loading?: boolean;
};

export type MetadataIndex = MetadataRecord & {
  index?: number;
  indexName?: string;
  indexFields?: string;
  indexType?: string;
  indexComment?: string;
};

export type MetadataJson = {
  columns: MetadataColumn[];
  indexes: MetadataIndex[];
  [key: string]: unknown;
};

export type MetadataTable = MetadataRecord & {
  serviceId?: string;
  tableId?: string;
  tableName?: string;
  tableLabelName?: string;
  publishStatus?: string;
  metadataJson?: MetadataJson;
  fields?: string[];
};

export type MetaDataPanelProps = {
  loading?: boolean | undefined;
  formData?: MetadataTable | undefined;
  onOk?: (() => void) | undefined;
};

export type MetaDataPanelRef = {
  Form?: () => FormRef['form'] | undefined;
};

export type SelectOption = {
  label: string;
  value: string;
  disabled?: boolean;
  [key: string]: unknown;
};

export type MetadataItemsContext = {
  formData?: MetadataTable | MetadataRecord | undefined;
  fieldOptions?: SelectOption[] | undefined;
  fieldItems?: MetadataRecord[] | undefined;
  tableOptions?: SelectOption[] | undefined;
  useBatch?: boolean | undefined;
  onRuleChange?: ((value: unknown, option?: MetadataRecord) => void) | undefined;
  ruleParamsItems?: MetadataRecord[] | undefined;
  changeTable?: ((tableId: string) => void) | undefined;
};

export type SetExpressionProps = {
  value?: string | undefined;
  onOk?: ((value: string) => void) | undefined;
};

export type SetFieldCodeProps = {
  formData?: MetadataTable | undefined;
  language?: string | undefined;
};

export type SetFieldDataProps = {
  parent?: MetadataTable | undefined;
  fieldOptions?: MetadataColumn[] | undefined;
  row?: MetadataRecord | undefined;
  onOk?: (() => void) | undefined;
};

export type SetFieldIndexProps = {
  formData?: MetadataTable | undefined;
};

export type SetFieldInfoProps = {
  parent?: MetadataTable | undefined;
  row?: MetadataRecord | undefined;
  useBatch?: boolean | undefined;
  tables?: MetadataTable[] | undefined;
  onOk?: (() => void) | undefined;
};

export type TablesContentProps = {
  useBatch?: boolean | undefined;
  tables?: MetadataTable[] | undefined;
};

export type FieldInfoSlotProps = {
  formData: MetadataRecord;
  onChange: (data: MetadataRecord) => void;
};

export type SetFieldListProps = {
  formData?: MetadataTable | undefined;
};

export type SetFieldRelProps = {
  parent?: MetadataTable | undefined;
  parentFields?: MetadataColumn[] | undefined;
  row?: MetadataRecord | undefined;
  onOk?: (() => void) | undefined;
};

export type FieldCellProps = TableChildProps & {
  onRowsChange?: ((row?: MetadataRecord) => void) | undefined;
};

export type ColumnNameCellProps = FieldCellProps & {
  topUnit?: string | undefined;
};

export type SortCellProps = FieldCellProps & {
  onSort?: ((row?: MetadataRecord) => void) | undefined;
};

export type NumberCellProps = FieldCellProps & {
  fieldKey: 'maxLength' | 'scale';
};

export type SelectCellProps = FieldCellProps & {
  options?: SelectOption[] | undefined;
};

export type FieldRelCellProps = TableChildProps & {
  options?: SelectOption[] | undefined;
};

export type RelationSelectCellProps = FieldRelCellProps & {
  fieldKey: 'parentColumn' | 'childColumn';
  onRowsChange?: ((row?: MetadataRecord) => void) | undefined;
};

export type OperationCellProps = TableChildProps & {
  onRemove?: ((row: MetadataRecord) => void) | undefined;
};

export type DataOperationCellProps = OperationCellProps & {
  parent?: MetadataTable | undefined;
  fieldOptions?: MetadataColumn[] | undefined;
  onReload?: (() => void) | undefined;
};

export type UpdateTableOperationProps = TableChildProps & {
  parent?: MetadataTable | undefined;
  parentFields?: MetadataColumn[] | undefined;
  onReload?: (() => void) | undefined;
  onRemove?: ((row: MetadataRecord) => void) | undefined;
};

export type AutoRuleCellProps = TableChildProps & {
  options?: SelectOption[] | undefined;
};

export type MetadataValueCellProps = {
  value?: unknown;
};

export type MetadataPayload<T = unknown> = {
  code?: number;
  message?: string;
  data?: T;
};

export type DataListPayload<T = MetadataRecord> = MetadataPayload<{
  objList?: T[];
  pageDesc?: { totalRows?: number };
}>;

export type FieldAddMenu = NonNullable<MenuProps['items']>;
