export const COMPONENT_CONTRACT_V1_VERSION = '1.0.0' as const;

export type ContractValueType =
  | 'string'
  | 'number'
  | 'boolean'
  | 'enum'
  | 'object'
  | 'array'
  | 'function'
  | 'SchemaNode'
  | 'Expression'
  | 'any';

/** Data types for flow-node ports — determines connection compatibility */
export type PortDataType = 'any' | 'string' | 'number' | 'boolean' | 'object' | 'array' | 'void';

/** A single input or output port on a flow node */
export interface ContractPort {
  id: string;
  label: string;
  dataType: PortDataType;
  required?: boolean;
  description?: string;
}

/** Port definitions for flow-node contracts */
export interface ContractPorts {
  inputs?: ContractPort[];
  outputs?: ContractPort[];
}

export interface ContractParam {
  name: string;
  type: string;
  required?: boolean;
  description?: string;
}

export type ContractPropSetterType =
  | 'text'
  | 'textarea'
  | 'code'
  | 'json'
  | 'expression'
  | 'typedValue'
  | 'file'
  | 'variable'
  | 'leftValue'
  | 'enum'
  | 'enumList'
  | 'commandEnum'
  | 'object'
  | 'keyValueList'
  | 'objectList'
  | 'mapTable'
  | 'stringList'
  | 'color';

export type ContractTypedValueKind =
  | 'constant'
  | 'template'
  | 'variable'
  | 'variable-template'
  | 'fileId'
  | 'filePath'
  | 'json-string'
  | 'json-string-template'
  | 'list-as-map';

export type ContractSetterGroupCategory = 'data' | 'style' | 'interaction' | 'advanced';

export interface ContractSetterGroup {
  key: string;
  label: string;
  category: ContractSetterGroupCategory;
  icon?: string;
  defaultOpen?: boolean;
  order?: number;
}

export interface ContractPropSetterColumn {
  key: string;
  label?: string;
  prop: ContractProp;
  placement?: 'primary' | 'advanced';
  summary?: boolean | { prefix?: string; hideDefault?: boolean };
}

export interface ContractCommandEnumOption {
  value: string | number | boolean;
  label: string;
  groupLabel?: string;
  disabled?: boolean;
}

export interface ContractCommandEnumResult {
  options: ContractCommandEnumOption[];
}

export interface ContractPropSetterLanguageFrom {
  field: string;
  map?: Record<string, string>;
  fallback?: string;
}

export interface ContractPropSetterConfig {
  type: ContractPropSetterType;
  layout?: 'stacked' | 'compactList' | 'compactObject';
  placeholder?: string;
  readOnly?: boolean;
  language?: string;
  languageFrom?: ContractPropSetterLanguageFrom;
  /** Options command for commandEnum, or the constant mode of typedValue. */
  commandId?: string;
  commandPayload?: Record<string, unknown>;
  valueKinds?: ContractTypedValueKind[];
  accept?: string;
  /** Static file upload subfolder; resolved below the current project's static folder. */
  defaultFolderPath?: string;
  resourceLabel?: string;
  allowCustomVariable?: boolean;
  columns?: ContractPropSetterColumn[];
  rowTemplate?: Record<string, unknown>;
  rowTitleKey?: string;
  rowKeyField?: string;
  sortable?: boolean;
  confirmDelete?: boolean;
  addLabel?: string;
  emptyLabel?: string;
  toggleable?: boolean;
  toggleDefaultValue?: unknown;
  toggleOffValue?: unknown;
  inlineAdvanced?: boolean;
  unwrapInSingleGroup?: boolean;
  hideDefaultOption?: boolean;
  dependsOn?: string;
  enumListSelectionMode?: 'multiple' | 'singlePerGroup';
  objectModeValue?: unknown;
  arrayModeValue?: unknown;
  options?: ContractEnumOption[];
  multiSelect?: boolean;
  separator?: string;
  keyLabel?: string;
  valueLabel?: string;
  mapTableLayout?: 'horizontal' | 'table';
}

export type ContractPropConditionOperator =
  | 'truthy'
  | 'falsy'
  | 'eq'
  | 'ne'
  | 'in'
  | 'notIn'
  | 'exists'
  | 'empty'
  | 'notEmpty';

export type ContractPropDependencyScope = 'props' | 'row' | 'document';

export interface ContractPropCondition {
  field: string;
  op?: ContractPropConditionOperator;
  value?: unknown;
  values?: unknown[];
  scope?: ContractPropDependencyScope;
}

export type ContractPropDependsOn =
  | string
  | ContractPropCondition
  | { all: ContractPropDependsOn[] }
  | { any: ContractPropDependsOn[] }
  | { not: ContractPropDependsOn };

export type ContractPropResetOnHidden = boolean | 'default' | 'remove';

export interface ContractEnumOption {
  value: string | number | boolean;
  label?: string;
  groupLabel?: string;
  disabled?: boolean;
  dependsOn?: ContractPropDependsOn;
}

export type ContractEnumValue = string | number | boolean | ContractEnumOption;

export interface ContractPropEntry {
  key: string;
  prop: ContractProp;
}

export type ContractProps = ContractPropEntry[];

export type ContractPropsInput = ContractProps | Record<string, ContractProp> | undefined;

export interface ContractProp {
  type: ContractValueType;
  oneOf?: ContractProp[];
  required?: boolean;
  default?: unknown;
  enum?: ContractEnumValue[];
  shape?: Record<string, ContractProp>;
  items?: ContractProp;
  description?: string;
  allowExpression?: boolean;
  deprecated?: boolean;
  deprecatedMessage?: string;
  setter?: ContractPropSetterType | ContractPropSetterConfig;
  setterGroup?: string;
  dependsOn?: ContractPropDependsOn;
  resetOnHidden?: ContractPropResetOnHidden;
}

export interface ContractEvent {
  description?: string;
  params?: ContractParam[];
}

export interface ContractSlot {
  description?: string;
  multiple?: boolean;
}

export interface ContractChildren {
  type: 'none' | 'text' | 'node' | 'nodes' | 'mixed';
  description?: string;
  default?: unknown;
}

export interface ComponentContractV1 {
  componentType: string;
  displayNameKey?: string;
  runtimeType?: string;
  category?: string;
  icon?: string;
  usageScenario?: string;
  props?: ContractProps;
  setterGroups?: ContractSetterGroup[];
  events?: Record<string, ContractEvent>;
  slots?: Record<string, ContractSlot>;
  children?: ContractChildren;
  version: typeof COMPONENT_CONTRACT_V1_VERSION | string;
  deprecated?: boolean;
  deprecatedMessage?: string;

  /** Component accent color (e.g. for flow-node rendering) */
  color?: string;
  /** Human-readable description of the component */
  description?: string;
  /** Maximum number of instances allowed (e.g. 1 for start/end nodes) */
  maxInstances?: number;
  /** Input/output port definitions for flow-node components */
  ports?: ContractPorts;
}

export type ComponentContract = ComponentContractV1;

export function defineContractProps(props: ContractPropsInput): ContractProps {
  if (!props) {
    return [];
  }
  if (Array.isArray(props)) {
    return props.map((entry) => ({ key: entry.key, prop: entry.prop }));
  }
  return Object.entries(props).map(([key, prop]) => ({ key, prop }));
}

export function contractPropsToRecord(props: ContractPropsInput): Record<string, ContractProp> {
  const record: Record<string, ContractProp> = {};
  for (const { key, prop } of defineContractProps(props)) {
    record[key] = prop;
  }
  return record;
}

export function getContractPropEntries(
  contract: { props?: ContractPropsInput } | undefined,
): ContractProps {
  return defineContractProps(contract?.props);
}

export function getContractProp(
  contract: { props?: ContractPropsInput } | undefined,
  key: string,
): ContractProp | undefined {
  return contractPropsToRecord(contract?.props)[key];
}

export interface Diagnostic {
  level: 'error' | 'warning' | 'info';
  message: string;
  path?: string;
  code?: string;
}
