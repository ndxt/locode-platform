import type {
  EmptyProps,
  FormInstance,
  FormProps,
  ModalProps,
  SelectProps,
  TableProps,
  TreeSelectProps,
  UploadProps,
} from 'antd';
import type { ComponentType, CSSProperties, ReactNode } from 'react';

export type FormRef = {
  form: FormInstance;
  validate: () => Promise<Record<string, unknown>>;
  reset: () => void;
};

export type FormItemConfig = {
  key?: string;
  label?: ReactNode;
  type?: string;
  readonly?: boolean;
  validate?:
    | boolean
    | ((value: unknown, formData: Record<string, unknown>) => Promise<unknown> | unknown);
  property?: Record<string, unknown>;
  attrs?: Record<string, unknown>;
};

export type SmartFormProps = {
  items?: Array<FormItemConfig | null | false | ''>;
  data?: Record<string, unknown>;
  onChange?: (data: Record<string, unknown>) => void;
  widgets?: Record<string, ComponentType<any>>;
  children?: ReactNode;
} & Omit<FormProps, 'children' | 'form' | 'onChange' | 'onValuesChange'>;

export type TableRef = {
  reload: (
    params?: Record<string, unknown>,
    page?: { current?: number; pageSize?: number },
    sort?: { sort?: string; order?: string },
  ) => Promise<Record<string, unknown>[]>;
};

export type TableRow = Record<string, unknown>;

export type TableChildProps = {
  value?: unknown;
  row?: TableRow;
  record?: TableRow;
  index?: number;
};

export type TableSelectionChange = (keys: Array<string | number>, rows: TableRow[]) => void;

export type SmartTableProps = {
  columns?: Array<Record<string, unknown>>;
  query?: (params: Record<string, unknown>) => Promise<unknown>;
  data?: Array<Record<string, unknown>> | null;
  selection?: Record<string, unknown> | null;
  useOrder?: boolean;
  banOperation?: boolean;
  children?: ReactNode;
  scroll?: TableProps<Record<string, unknown>>['scroll'] | false;
} & Omit<
  TableProps<Record<string, unknown>>,
  'children' | 'columns' | 'dataSource' | 'onChange' | 'rowSelection' | 'scroll'
>;

export type ModalRef = {
  open: () => Promise<void>;
  ok: (payload?: unknown) => Promise<void>;
  cancel: () => Promise<void>;
};

export type SmartModalProps = {
  before?: () => Promise<boolean> | boolean;
  after?: (read: () => void) => Promise<void> | void;
  submit?: (payload?: unknown) => Promise<boolean | void> | boolean | void;
  close?: () => Promise<void> | void;
  children?: ReactNode;
} & Omit<
  ModalProps,
  'bodyStyle' | 'children' | 'confirmLoading' | 'onCancel' | 'onOk' | 'open' | 'title' | 'footer'
> & {
    title?: ModalProps['title'];
    footer?: ModalProps['footer'];
  };

export type SmartEmptyProps = EmptyProps;

export type CaptchaRef = {
  loadCaptcha: () => Promise<void>;
  getCaptcha: () => Promise<void>;
};

export type SendVerifyProps = {
  verifyType: string;
  sendValue: string;
  checkValue?: () => Promise<unknown> | unknown;
};

export type SendVerifyForm = {
  captchaCode?: string;
};

export type CommonSelectOption = {
  label?: ReactNode;
  value?: string | number;
  disabled?: boolean;
  [key: string]: unknown;
};

export type DictSelectProps = Omit<SelectProps, 'options'> & {
  catalogCode?: string;
  readonly?: boolean;
  disabledOption?: unknown[];
  options?: CommonSelectOption[];
};

export type DictListSelectProps = Omit<SelectProps, 'options'> & {
  topUnit?: string;
  readonly?: boolean;
  disabledOption?: unknown[];
};

export type UnitSelectProps = Omit<TreeSelectProps, 'treeData'> & {
  topUnit?: string;
  readonly?: boolean;
  disabledOption?: unknown[];
};

export type UserSelectProps = Omit<SelectProps, 'options'> & {
  topUnit?: string;
  groupId?: string;
  readonly?: boolean;
  disabledOption?: unknown[];
  onResult?: (rows: Record<string, unknown>[]) => void;
};

export type RoleSelectProps = Omit<TreeSelectProps, 'treeData'> & {
  topUnit?: string;
  applicationId?: string;
  readonly?: boolean;
  disabledOption?: unknown[];
  banDefault?: boolean;
};

export type RuleSelectProps = Omit<SelectProps, 'options'> & {
  topUnit?: string;
  readonly?: boolean;
  disabledOption?: unknown[];
};

export type PageSelectProps = Omit<SelectProps, 'options'> & {
  topUnit?: string;
  readonly?: boolean;
  disabledOption?: unknown[];
};

export type ModuleSelectProps = Omit<TreeSelectProps, 'treeData'> & {
  appInfo?: Record<string, unknown>;
  applicationId?: string;
  useAll?: boolean;
  readonly?: boolean;
  disabledOption?: unknown[];
};

export type ResourceSelectProps = Omit<SelectProps, 'options'> & {
  topUnit?: string;
  applicationId?: string;
  sourceType?: unknown;
  readonly?: boolean;
  disabledOption?: unknown[];
};

export type IconSelectProps = Omit<SelectProps, 'options'> & {
  readonly?: boolean;
};

export type SmartTreeSelectProps = TreeSelectProps & {
  options?: TreeSelectProps['treeData'];
  disabledOption?: unknown[];
};

export type SmartUploadProps = Omit<UploadProps, 'onChange' | 'value'> & {
  value?: string | string[];
  onChange?: (value: string | string[]) => void;
  libraryId?: string;
  folderPath?: string;
  text?: ReactNode;
  ok?: (file: Record<string, unknown>) => void;
};

export type CodeEditorProps = {
  value?: string;
  language?: string;
  readonly?: boolean;
  height?: number | string;
  className?: string;
  style?: CSSProperties;
  onChange?: (value: string) => void;
};

export type ExpressionVariable = {
  key: string;
  name?: string;
  type?: string;
  value?: string;
  [key: string]: unknown;
};

export type ExpressionFunctionItem = {
  key: string;
  title: string;
  label: string;
  info?: string;
};

export type ExpressionFunctionGroup = {
  key: string;
  title: string;
  children: ExpressionFunctionItem[];
};

export type ExpressionProps = {
  value?: string;
  readonly?: boolean;
  params?: ExpressionVariable[];
  onChange?: (value: string) => void;
};
