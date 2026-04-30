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

export type ValidationRuleCategory =
  | '业务类型'
  | '数值校验'
  | '字符串校验'
  | '字段属性关系'
  | '其他类别';

export type ValidationParamType =
  | '日期型'
  | '字符串'
  | '双精度浮点型'
  | '整型'
  | '浮点型'
  | '长整型'
  | '日期时间型'
  | '布尔型';

export interface ValidationRuleParameter {
  id: string;
  name: string;
  type: ValidationParamType;
}

export interface ValidationRule {
  id: string;
  ruleId: string;
  ruleName: string;
  category: ValidationRuleCategory;
  expression: string;
  description: string;
  invalidMessage: string;
  params: ValidationRuleParameter[];
}

export interface PermissionExpression {
  id: string;
  name: string;
  expression: string;
  description: string;
}

export type PermissionReferenceKind = 'user' | 'organization' | 'role' | 'job';

export interface PermissionReferenceItem {
  id: string;
  code: string;
  name: string;
  kind: PermissionReferenceKind;
  description?: string;
  meta?: Record<string, string | number>;
}

export interface PermissionPreviewHit {
  id: string;
  userCode: string;
  userName: string;
  loginName: string;
  organization: string;
  source: string;
}
