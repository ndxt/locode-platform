export type DictSearchParams = {
  catalogCode?: string;
  catalogName?: string;
  applicationId?: string;
  catalogType?: 'L' | 'T' | '';
};

export type DictRow = {
  catalogCode?: string;
  catalogName?: string;
  catalogType?: 'L' | 'T' | string;
  catalogStyle?: string;
  catalogDesc?: string;
  applicationId?: string;
  relativeOs?: string;
  lastUpdateTime?: string;
  dataDictionaries?: DictDetailRow[];
  fieldDesc?: Record<string, { isUse?: string; value?: string } | string>;
  [key: string]: unknown;
};

export type DictDetailRow = {
  id?: number;
  dataCode?: string;
  dataValue?: string;
  dataOrder?: number;
  dataStatus?: 'T' | 'F' | string;
  parentCode?: string;
  extraCode2?: string;
  dataDesc?: string;
  children?: DictDetailRow[];
  [key: string]: unknown;
};

export type SetDictProps = {
  row?: DictRow;
  onOk?: () => void;
};

export type SetDictDetailProps = {
  row?: DictDetailRow;
  parent?: DictDetailRow;
  dataOrder?: number;
  triggerType?: 'button' | 'edit' | 'child';
  onOk?: (row: DictDetailRow) => void;
};

export type SyncDictFormData = {
  resId?: string;
  tableId?: string;
  valueKey?: string;
  titleKey?: string;
  sort?: string;
  order?: 'asc' | 'desc' | string;
  params?: string;
  [key: string]: unknown;
};

export type SyncDictOption = {
  label: string;
  value: string;
  [key: string]: unknown;
};

export type SyncDictFormOptions = {
  formData: SyncDictFormData;
  tableOptions: SyncDictOption[];
  keyOptions: SyncDictOption[];
  changeRes: (value: unknown) => void;
  changeTable: (value: unknown) => void;
};

export type SyncDictProps = {
  parent?: DictRow;
  onOk?: (rows: DictDetailRow[]) => void;
};
