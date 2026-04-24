export type CacheRecord = Record<string, unknown>;

export type SearchTreeOptions = {
  keys?: string[];
  subKey?: string;
};

export type BuildTreeOptions = {
  key?: string;
  parentKey?: string;
  subKey?: string;
  cb?: (node: any, index: number) => void;
};

export type FlatTreeOptions = {
  subKey?: string;
  cb?: (node: any) => void;
};

export type DisabledSubsOptions = {
  pid?: unknown[];
  key?: string;
  parentKey?: string;
  cb?: (node: any) => void;
};

export type FileIconInfo = {
  icon: string;
  color: string;
};

export type DbRow<T = unknown> = {
  key: string;
  value: T;
};

export type RuleConfig = {
  rule: RegExp;
  message: string;
  text?: string;
};
