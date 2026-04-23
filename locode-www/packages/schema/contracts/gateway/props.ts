import {
  type ContractEnumOption,
  type ContractProp,
  type ContractPropEntry,
  type ContractProps,
  type ContractPropSetterConfig,
  type ContractTypedValueKind,
} from '../../types/contract';

export function propEntry(key: string, prop: ContractProp): ContractPropEntry {
  return { key, prop };
}

// ---------------------------------------------------------------------------
// Contract definitions
// ---------------------------------------------------------------------------

export function textProp(description: string, options: Partial<ContractProp> = {}): ContractProp {
  return {
    type: 'string',
    description,
    ...options,
  };
}

export function numberProp(description: string, options: Partial<ContractProp> = {}): ContractProp {
  return {
    type: 'number',
    description,
    ...options,
  };
}

export function booleanProp(
  description: string,
  options: Partial<ContractProp> = {},
): ContractProp {
  return {
    type: 'boolean',
    description,
    ...options,
  };
}

export function enumProp(
  description: string,
  values: NonNullable<ContractProp['enum']>,
  options: Partial<ContractProp> = {},
): ContractProp {
  return {
    type: 'enum',
    enum: values,
    description,
    ...options,
  };
}

export function enumOption(value: string | number, label: string): ContractEnumOption {
  return { value, label };
}

export function readOnlyMirrorProp(description: string, defaultValue: string): ContractProp {
  return {
    type: 'string',
    default: defaultValue,
    description,
    setter: {
      type: 'text',
      readOnly: true,
    },
  };
}

export function variableProp(description: string): ContractProp {
  return {
    type: 'object',
    default: {
      __type__: 'variable',
      value: '',
    },
    description,
    setter: {
      type: 'variable',
      placeholder: '数据集名.变量名',
    },
  };
}

export function rightValueProp(description: string): ContractProp {
  return {
    type: 'object',
    default: {
      __type__: 'rightValue',
      value: '',
    },
    description,
    allowExpression: true,
    setter: {
      type: 'rightValue',
      placeholder: '数据集名.变量名 或表达式',
    },
  };
}

export function objectListProp(
  description: string,
  columns: Array<{ key: string; label?: string; prop: ContractProp }>,
  rowTemplate: Record<string, unknown>,
): ContractProp {
  return {
    type: 'array',
    default: [],
    description,
    setter: {
      type: 'objectList',
      columns,
      rowTemplate,
    },
  };
}

export function mapTableProp(description: string): ContractProp {
  return {
    type: 'object',
    default: {},
    description,
    setter: {
      type: 'mapTable',
    },
  };
}

export function stringListProp(description: string): ContractProp {
  return {
    type: 'array',
    default: [],
    description,
    setter: {
      type: 'stringList',
    },
  };
}

export function expressionStringProp(description: string, defaultValue = ''): ContractProp {
  return {
    type: 'string',
    default: defaultValue,
    description,
    allowExpression: true,
    setter: {
      type: 'expression',
    },
  };
}

export interface TypedValueSetterOptions {
  valueKinds?: ContractTypedValueKind[];
  allowCustomVariable?: boolean;
  columns?: Array<{ key: string; label?: string; prop: ContractProp }>;
}

export function typedValueSetter(options: TypedValueSetterOptions = {}): ContractPropSetterConfig {
  return {
    type: 'typedValue',
    valueKinds: options.valueKinds ?? ['constant', 'template', 'variable'],
    allowCustomVariable: options.allowCustomVariable ?? false,
    ...(options.columns ? { columns: options.columns } : {}),
  };
}

export function typedValueProp(
  description: string,
  options: TypedValueSetterOptions & {
    defaultValue?: unknown;
  } = {},
): ContractProp {
  return {
    type: 'any',
    default: options.defaultValue ?? '',
    description,
    setter: typedValueSetter(options),
  };
}

export type GatewayCallParamPropKind =
  | 'text'
  | 'number'
  | 'boolean'
  | 'enum'
  | 'variable'
  | 'rightValue'
  | 'expression'
  | 'typedValue'
  | 'listAsMap'
  | 'mapTable'
  | 'stringList'
  | 'objectList'
  | 'json'
  | 'file';

export interface GatewayCallParamPropColumn {
  key: string;
  label?: string;
  description?: string;
  kind?: GatewayCallParamPropKind;
  default?: unknown;
  values?: Array<string | number | boolean | ContractEnumOption>;
}

export interface GatewayCallParamPropDescriptor {
  key: string;
  description: string;
  kind?: GatewayCallParamPropKind;
  default?: unknown;
  required?: boolean;
  values?: Array<string | number | boolean | ContractEnumOption>;
  columns?: GatewayCallParamPropColumn[];
  rowTemplate?: Record<string, unknown>;
  valueKinds?: ContractTypedValueKind[];
}

function toEnumOption(value: string | number | boolean | ContractEnumOption): ContractEnumOption {
  if (typeof value === 'object') {
    return value;
  }
  return { value, label: String(value) };
}

function callParamColumnToSetterColumn(column: GatewayCallParamPropColumn): {
  key: string;
  label?: string;
  prop: ContractProp;
} {
  return {
    key: column.key,
    ...(column.label ? { label: column.label } : {}),
    prop: gatewayCallParamProp({
      key: column.key,
      description: column.description ?? column.label ?? column.key,
      kind: column.kind ?? 'text',
      ...(column.default !== undefined ? { default: column.default } : {}),
      ...(column.values ? { values: column.values } : {}),
    }),
  };
}

function withCommonPropOptions(
  prop: ContractProp,
  descriptor: GatewayCallParamPropDescriptor,
): ContractProp {
  return {
    ...prop,
    ...(descriptor.required !== undefined ? { required: descriptor.required } : {}),
  };
}

export function gatewayCallParamProp(descriptor: GatewayCallParamPropDescriptor): ContractProp {
  const kind = descriptor.kind ?? 'text';
  const defaultValue = descriptor.default;

  if (kind === 'boolean') {
    return withCommonPropOptions(
      booleanProp(descriptor.description, {
        default: typeof defaultValue === 'boolean' ? defaultValue : false,
      }),
      descriptor,
    );
  }

  if (kind === 'number') {
    return withCommonPropOptions(
      numberProp(descriptor.description, {
        default: typeof defaultValue === 'number' ? defaultValue : 0,
      }),
      descriptor,
    );
  }

  if (kind === 'enum') {
    const values = descriptor.values?.map(toEnumOption) ?? [];
    return withCommonPropOptions(
      enumProp(descriptor.description, values, {
        default: defaultValue ?? values[0]?.value,
        setter: 'enum',
      }),
      descriptor,
    );
  }

  if (kind === 'variable') {
    return withCommonPropOptions(variableProp(descriptor.description), descriptor);
  }

  if (kind === 'rightValue') {
    return withCommonPropOptions(rightValueProp(descriptor.description), descriptor);
  }

  if (kind === 'expression') {
    return withCommonPropOptions(
      expressionStringProp(
        descriptor.description,
        typeof defaultValue === 'string' ? defaultValue : '',
      ),
      descriptor,
    );
  }

  if (kind === 'typedValue') {
    const options: TypedValueSetterOptions & { defaultValue?: unknown } = {
      valueKinds: descriptor.valueKinds ?? [
        'constant',
        'template',
        'variable',
        'json-string',
        'json-string-template',
      ],
      defaultValue: defaultValue ?? {
        __type__: 'template',
        value: '',
      },
    };
    return withCommonPropOptions(typedValueProp(descriptor.description, options), descriptor);
  }

  if (kind === 'listAsMap') {
    const options: TypedValueSetterOptions & { defaultValue?: unknown } = {
      valueKinds: descriptor.valueKinds ?? [
        'constant',
        'template',
        'variable',
        'json-string',
        'json-string-template',
        'list-as-map',
      ],
      defaultValue: defaultValue ?? {
        __type__: 'list-as-map',
        value: [],
      },
      ...(descriptor.columns
        ? { columns: descriptor.columns.map(callParamColumnToSetterColumn) }
        : {}),
    };
    return withCommonPropOptions(typedValueProp(descriptor.description, options), descriptor);
  }

  if (kind === 'mapTable') {
    return withCommonPropOptions(mapTableProp(descriptor.description), descriptor);
  }

  if (kind === 'stringList') {
    return withCommonPropOptions(stringListProp(descriptor.description), descriptor);
  }

  if (kind === 'objectList') {
    return withCommonPropOptions(
      objectListProp(
        descriptor.description,
        descriptor.columns?.map(callParamColumnToSetterColumn) ?? [],
        descriptor.rowTemplate ?? {},
      ),
      descriptor,
    );
  }

  if (kind === 'json' || kind === 'file') {
    return withCommonPropOptions(
      {
        type: 'object',
        default: defaultValue ?? {},
        description: descriptor.description,
        setter: 'json',
      },
      descriptor,
    );
  }

  return withCommonPropOptions(
    textProp(descriptor.description, {
      default: typeof defaultValue === 'string' ? defaultValue : '',
    }),
    descriptor,
  );
}

export function gatewayCallParamsProps(
  descriptors: GatewayCallParamPropDescriptor[],
): ContractProps {
  return descriptors.map((descriptor) =>
    propEntry(descriptor.key, gatewayCallParamProp(descriptor)),
  );
}

const gatewayNodeLogLevelOptions = [
  enumOption('error', 'Error'),
  enumOption('info', 'Info'),
  enumOption('debug', 'Debug'),
];

export const gatewayCommonNodeProps: ContractProps = [
  propEntry('name', textProp('节点名称，用于生成后台节点 name。', { default: '' })),
  propEntry(
    'description',
    textProp('节点说明，用于生成后台节点 description。', {
      default: '',
      setter: 'textarea',
    }),
  ),
  propEntry(
    'exceptionAsError',
    booleanProp('执行节点异常时，是否将异常视为错误并中断流程。', { default: true }),
  ),
  propEntry(
    'logLevel',
    enumProp('节点日志级别：error|info|debug，默认info。', gatewayNodeLogLevelOptions, {
      default: 'info',
      setter: 'enum',
    }),
  ),
];
