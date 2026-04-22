export type CacheRecord = Record<string, unknown>;

export type SearchTreeOptions = {
  keys?: string[];
  subKey?: string;
};

export type BuildTreeOptions = {
  key?: string;
  parentKey?: string;
  subKey?: string;
};
