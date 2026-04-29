export type DictionaryViewId =
  | 'dictionary.dict'
  | 'dictionary.validation'
  | 'dictionary.permissionExpression'
  | 'dictionary.constant';

export type DictionaryCatalogType = 'list' | 'tree';

export type DictionaryStatus = 'enabled' | 'disabled';

export type DictionaryDetailStatus = 'enabled' | 'disabled';

export type DictionaryFieldKey =
  | 'dataCode'
  | 'dataValue'
  | 'dataOrder'
  | 'parentCode'
  | 'extraCode'
  | 'dataDesc'
  | 'dataStatus';

export type DictionaryFieldLabels = Record<DictionaryFieldKey, string>;

export interface DictionaryCatalog {
  id: string;
  catalogCode: string;
  catalogName: string;
  catalogType: DictionaryCatalogType;
  applicationNames: string[];
  catalogDesc: string;
  fieldLabels: DictionaryFieldLabels;
  order: number;
  status: DictionaryStatus;
}

export interface DictionaryDetail {
  id: string;
  dictionaryId: string;
  dataCode: string;
  dataValue: string;
  dataOrder: number;
  parentCode: string;
  extraCode: string;
  dataDesc: string;
  dataStatus: DictionaryDetailStatus;
}
