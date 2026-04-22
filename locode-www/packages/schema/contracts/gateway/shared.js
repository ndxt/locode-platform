// ---------------------------------------------------------------------------
// Gateway Node Contracts — unified ComponentContract definitions
// ---------------------------------------------------------------------------
import { defineContractProps, } from '../../types/contract';
/** Port data type display colors */
export const PORT_TYPE_COLORS = {
    any: '#94a3b8',
    string: '#22c55e',
    number: '#3b82f6',
    boolean: '#f59e0b',
    object: '#8b5cf6',
    array: '#ec4899',
    void: '#6b7280',
};
function propEntry(key, prop) {
    return { key, prop };
}
// ---------------------------------------------------------------------------
// Contract definitions
// ---------------------------------------------------------------------------
function textProp(description, options = {}) {
    return {
        type: 'string',
        description,
        ...options,
    };
}
function numberProp(description, options = {}) {
    return {
        type: 'number',
        description,
        ...options,
    };
}
function booleanProp(description, options = {}) {
    return {
        type: 'boolean',
        description,
        ...options,
    };
}
function enumProp(description, values, options = {}) {
    return {
        type: 'enum',
        enum: values,
        description,
        ...options,
    };
}
function enumOption(value, label) {
    return { value, label };
}
function readOnlyMirrorProp(description, defaultValue) {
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
function variableProp(description) {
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
function rightValueProp(description) {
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
function objectListProp(description, columns, rowTemplate) {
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
function mapTableProp(description) {
    return {
        type: 'object',
        default: {},
        description,
        setter: {
            type: 'mapTable',
        },
    };
}
function stringListProp(description) {
    return {
        type: 'array',
        default: [],
        description,
        setter: {
            type: 'stringList',
        },
    };
}
function expressionStringProp(description, defaultValue = '') {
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
function typedValueProp(description, options = {}) {
    return {
        type: 'any',
        default: options.defaultValue ?? '',
        description,
        setter: {
            type: 'typedValue',
            valueKinds: options.valueKinds ?? ['constant', 'template', 'variable'],
            allowCustomVariable: options.allowCustomVariable ?? false,
            ...(options.columns ? { columns: options.columns } : {}),
        },
    };
}
const branchConditionsProp = objectListProp('分支条件列表，真实执行表达式仍然写在边上。', [
    { key: 'name', label: '名称', prop: textProp('分支名称', { default: '' }) },
    {
        key: 'expression',
        label: '表达式',
        prop: {
            type: 'string',
            default: '',
            description: '条件表达式',
            allowExpression: true,
            setter: {
                type: 'expression',
            },
        },
    },
], {
    name: '条件',
    expression: '',
});
const gatewayResultTypeOptions = [
    enumOption('model', 'Model'),
    enumOption('state', 'State'),
    enumOption('data', 'Data'),
    enumOption('raw', 'Raw'),
    enumOption('file', 'File'),
    enumOption('error', 'Error'),
    enumOption('dump', 'Dump'),
];
const gatewayCycleTypeOptions = [
    enumOption('forEach', 'For Each'),
    enumOption('range', 'Range'),
    enumOption('traverseTree', 'Traverse Tree'),
];
const gatewayTraverseTypeOptions = [
    enumOption('depthFirst', 'Depth First'),
    enumOption('breadthFirst', 'Breadth First'),
];
const gatewayQueryTypeOptions = [
    enumOption('get', 'Get'),
    enumOption('list', 'List'),
];
const gatewayOfflineFileFormatOptions = [
    enumOption('csv', 'CSV'),
    enumOption('json', 'JSON'),
    enumOption('excel', 'Excel'),
];
const gatewayUpdateTypeOptions = [
    enumOption('new', 'Create'),
    enumOption('update', 'Update'),
    enumOption('delete', 'Delete'),
    enumOption('merge', 'Merge'),
    enumOption('softDelete', 'Soft Delete'),
    enumOption('updateWithVersion', 'Update With Version'),
];
const gatewayScriptTypeOptions = [
    enumOption('python', 'Python'),
    enumOption('js', 'JavaScript'),
];
const gatewayNodeLogLevelOptions = [
    enumOption('error', 'Error'),
    enumOption('info', 'Info'),
    enumOption('debug', 'Debug'),
];
const gatewayCommonNodeProps = [
    propEntry('name', textProp('节点名称，用于生成后台节点 name。', { default: '' })),
    propEntry('description', textProp('节点说明，用于生成后台节点 description。', {
        default: '',
        setter: 'textarea',
    })),
    propEntry('exceptionAsError', booleanProp('执行节点异常时，是否将异常视为错误并中断流程。', { default: false })),
    propEntry('logLevel', enumProp('节点日志级别：error|info|debug，默认info。', gatewayNodeLogLevelOptions, {
        default: 'info',
        setter: 'enum',
    })),
];
const gatewayFocusedProps = {
    'Gateway.Start': [
        propEntry('httpMethod', readOnlyMirrorProp('HTTP 方法镜像，以接口级 taskType 为准', 'GET')),
        propEntry('path', readOnlyMirrorProp('路由镜像，以接口级 routeUrl 为准', '/')),
    ],
    'Gateway.End': [
        propEntry('resultType', enumProp('返回类型：model|state|data|raw|file|error|dump，默认model', gatewayResultTypeOptions, { default: 'model', setter: 'enum' })),
        propEntry('returnData', typedValueProp('返回数据或数据集引用，resultType 为 data/raw/file/error 时常用', {
            valueKinds: ['constant', 'template', 'variable'],
            allowCustomVariable: false,
            defaultValue: '',
        })),
        propEntry('resultOptions', textProp('兼容旧字段，等同 resultType', { default: '' })),
    ],
    'Gateway.DataDefinition': [
        propEntry('jsonValue', {
            type: 'any',
            default: '{}',
            required: true,
            description: '根据描述语言生成一个新的数据集',
            setter: {
                type: 'textarea',
                placeholder: '{}',
            },
        }),
    ],
    'Gateway.SqlQuery': [
        propEntry('databaseId', textProp('数据库ID, 必填', {
            default: '',
            required: true,
            setter: {
                type: 'commandEnum',
                commandId: 'locode.database.listBoundResourceOptions',
            },
        })),
        propEntry('querySql', {
            type: 'string',
            default: '',
            required: true,
            description: '查询 SQL 文本',
            setter: {
                type: 'textarea',
                placeholder: 'select * from demo where id = :id',
            },
        }),
        propEntry('firstRowAsObject', booleanProp('是否将第一行作为对象返回，默认false', { default: false })),
        propEntry('offlineFile', booleanProp('是否输出离线文件，默认false', {
            default: false,
            dependsOn: { field: 'firstRowAsObject', op: 'falsy' },
            resetOnHidden: 'default',
        })),
        propEntry('offlineFileFormat', enumProp('离线文件格式：csv|json|excel，默认csv', gatewayOfflineFileFormatOptions, {
            default: 'csv',
            setter: 'enum',
            dependsOn: { field: 'offlineFile', value: true },
            resetOnHidden: 'default',
        })),
        propEntry('isPaging', booleanProp('是否按分页查询，默认false', {
            default: false,
            dependsOn: { field: 'firstRowAsObject', op: 'falsy' },
            resetOnHidden: 'default',
        })),
        propEntry('isReturnPageInfo', booleanProp('是否返回分页数据，仅分页查询时有效，默认false', {
            default: false,
            dependsOn: {
                all: [
                    { field: 'firstRowAsObject', op: 'falsy' },
                    { field: 'isPaging', value: true },
                ],
            },
            resetOnHidden: 'default',
        })),
        propEntry('isAppendRequestParams', booleanProp('是否将 HTTP 请求参数追加到查询条件，默认false', { default: false })),
        propEntry('queryParams', typedValueProp('查询参数 MAP，支持 pageNo 和 pageSize 分页参数', {
            valueKinds: ['constant', 'template', 'variable', 'json-string', 'json-string-template', 'list-as-map'],
            defaultValue: {
                __type__: 'list-as-map',
                value: [],
            },
            columns: [
                { key: 'key', label: '请求参数名', prop: textProp('请求参数名', { default: '' }) },
            ],
        })),
        propEntry('extraFilters', typedValueProp('额外过滤条件 MAP', {
            valueKinds: ['constant', 'template', 'variable', 'json-string', 'json-string-template', 'list-as-map'],
            defaultValue: {
                __type__: 'list-as-map',
                value: [],
            },
            columns: [
                { key: 'key', label: '过滤参数名', prop: textProp('过滤参数名', { default: '' }) },
            ],
        })),
    ],
    'Gateway.Branch': [
        propEntry('conditions', branchConditionsProp),
        propEntry('elseBranch', booleanProp('是否保留 else 分支出口', { default: true })),
    ],
    'Gateway.LoopStart': [
        propEntry('cycleType', enumProp('循环方式：forEach|range|traverseTree，默认forEach', gatewayCycleTypeOptions, {
            default: 'forEach',
            setter: 'enum',
        })),
        propEntry('loopObject', {
            ...expressionStringProp('forEach/traverseTree 的遍历对象，通常为数据集引用'),
            dependsOn: { field: 'cycleType', op: 'in', values: ['forEach', 'traverseTree'] },
            resetOnHidden: 'default',
        }),
        propEntry('source', {
            ...expressionStringProp('兼容旧字段，等同 loopObject'),
            dependsOn: { field: 'cycleType', op: 'in', values: ['forEach', 'traverseTree'] },
            resetOnHidden: 'default',
        }),
        propEntry('rangeBegin', numberProp('range 起始值，默认0', {
            default: 0,
            dependsOn: { field: 'cycleType', value: 'range' },
            resetOnHidden: 'default',
        })),
        propEntry('rangeEnd', numberProp('range 结束值（不包含），默认0', {
            default: 0,
            dependsOn: { field: 'cycleType', value: 'range' },
            resetOnHidden: 'default',
        })),
        propEntry('rangeStep', numberProp('range 步长，默认1', {
            default: 1,
            dependsOn: { field: 'cycleType', value: 'range' },
            resetOnHidden: 'default',
        })),
        propEntry('traverseType', enumProp('traverseTree 遍历方式：depthFirst|breadthFirst，默认depthFirst', gatewayTraverseTypeOptions, {
            default: 'depthFirst',
            setter: 'enum',
            dependsOn: { field: 'cycleType', value: 'traverseTree' },
            resetOnHidden: 'default',
        })),
        propEntry('childrenField', textProp('traverseTree 子节点字段名，默认children', {
            default: 'children',
            dependsOn: { field: 'cycleType', value: 'traverseTree' },
            resetOnHidden: 'default',
        })),
        propEntry('maxLoopTimes', numberProp('最大循环次数，默认10000', { default: 10000 })),
    ],
    'Gateway.LoopBreak': [
        propEntry('columnName', textProp('兼容示例字段，循环节点ID', { default: '' })),
    ],
    'Gateway.LoopContinue': [
        propEntry('columnName', textProp('兼容示例字段，循环节点ID', { default: '' })),
    ],
    'Gateway.Query': [
        propEntry('tableId', textProp('元数据表ID, 必填', {
            default: '',
            required: true,
            setter: {
                type: 'commandEnum',
                commandId: 'locode.database.listMetadataTableOptions',
            },
        })),
        propEntry('queryType', enumProp('查询类别：get|list，默认get', gatewayQueryTypeOptions, { default: 'get', setter: 'enum' })),
        propEntry('desensitize', booleanProp('结果是否脱敏处理，默认false', { default: false })),
        propEntry('withChildrenDeep', numberProp('级联查询深度，仅 queryType=get 时有效，默认1', {
            default: 1,
            dependsOn: { field: 'queryType', value: 'get' },
        })),
        propEntry('pageNo', numberProp('页码，默认1', {
            default: 1,
            dependsOn: {
                all: [
                    { field: 'queryType', value: 'list' },
                    { field: 'isReturnPageInfo', value: true },
                ]
            },
        })),
        propEntry('pageSize', numberProp('每页数量，默认20', {
            default: 20,
            dependsOn: {
                all: [
                    { field: 'queryType', value: 'list' },
                    { field: 'isReturnPageInfo', value: true },
                ]
            },
        })),
        propEntry('isReturnPageInfo', booleanProp('是否返回分页数据，仅 queryType=list 时有效，默认false', {
            default: false,
            dependsOn: { field: 'queryType', value: 'list' },
            resetOnHidden: 'default',
        })),
        propEntry('isAppendRequestParams', booleanProp('是否将 HTTP 请求参数追加到查询条件，默认false', { default: false })),
        propEntry('queryParams', typedValueProp('查询参数 MAP，支持 pageNo 和 pageSize 分页参数', {
            valueKinds: ['constant', 'template', 'variable', 'json-string', 'json-string-template', 'list-as-map'],
            defaultValue: {
                __type__: 'variable',
                value: "",
            },
            columns: [
                { key: 'key', label: '请求参数名', prop: textProp('请求参数名', { default: '' }) },
            ],
        })),
    ],
    'Gateway.Update': [
        propEntry('tableId', textProp('元数据表ID', {
            default: '',
            required: true,
            setter: {
                type: 'commandEnum',
                commandId: 'locode.database.listMetadataTableOptions',
            },
        })),
        propEntry('updateType', enumProp('修改类别', gatewayUpdateTypeOptions, {
            default: 'update',
            setter: 'enum',
        })),
        propEntry('withChildrenDeep', numberProp('级联查询深度', { default: 0 })),
        propEntry('data', {
            ...variableProp('待更新的数据集'),
            required: true,
        }),
    ],
    'Gateway.SqlRun': [
        propEntry('databaseId', textProp('数据库ID', {
            default: '',
            required: true,
            setter: {
                type: 'commandEnum',
                commandId: 'locode.database.listBoundResourceOptions',
            },
        })),
        propEntry('runSql', {
            type: 'string',
            default: '',
            required: true,
            description: '执行 SQL 或存储过程调用',
            setter: {
                type: 'textarea',
                placeholder: 'update demo set name = :name where id = :id',
            },
        }),
        propEntry('isBatch', booleanProp('是否批量执行', { default: false })),
        propEntry('isAppendRequestParams', booleanProp('是否将 HTTP 请求参数追加到参数对象', { default: false })),
        propEntry('runParams', {
            type: 'any',
            default: {},
            description: 'SQL 参数对象；批量模式时可填写数组',
            setter: {
                type: 'json',
            },
        }),
    ],
    'Gateway.CallModule': [
        propEntry('optApiId', textProp('子 API 的 ID', { default: '', required: true })),
        propEntry('requestParams', {
            type: 'object',
            default: {},
            description: '传给子 API 的请求参数对象',
            setter: {
                type: 'json',
            },
        }),
    ],
    'Gateway.DefineData': [
        propEntry('jsonValue', {
            type: 'any',
            default: '{}',
            required: true,
            description: '根据描述语言生成新的数据集',
            setter: {
                type: 'textarea',
                placeholder: '{}',
            },
        }),
    ],
    'Gateway.Filter': [
        propEntry('data', {
            ...variableProp('原始数据集变量'),
            required: true,
        }),
        propEntry('filters', objectListProp('过滤规则列表', [
            {
                key: 'filter',
                label: '过滤表达式',
                prop: {
                    type: 'string',
                    default: '',
                    description: '条件过滤表达式',
                    allowExpression: true,
                    setter: { type: 'expression' },
                },
            },
            { key: 'description', label: '说明', prop: textProp('过滤条件描述', { default: '' }) },
        ], { filter: '', description: '' })),
    ],
    'Gateway.Append': [
        propEntry('targetData', {
            ...rightValueProp('目标数据集，指向需要添加派生字段的数据集'),
            required: true,
        }),
        propEntry('fieldMap', mapTableProp('派生字段映射关系，key 为字段名，value 为计算表达式')),
    ],
    'Gateway.Check': [
        propEntry('targetData', {
            ...rightValueProp('待校验的数据'),
            required: true,
        }),
        propEntry('appendResult', booleanProp('是否在源数据中追加校验结果', { default: false })),
        propEntry('resultFieldName', textProp('校验结果属性标签 boolean 值', { default: '__check_rule_result' })),
        propEntry('appendMsg', booleanProp('是否在源数据中追加校验结果描述', { default: false })),
        propEntry('msgFieldName', textProp('校验结果描述属性标签', { default: '__check_rule_result_msg' })),
        propEntry('ruleRefTableMate', stringListProp('表 ID，可以是多个')),
        propEntry('checkRules', objectListProp('校验规则列表', [
            { key: 'fieldName', label: '字段名', prop: textProp('待校验字段名称', { default: '' }) },
            { key: 'ruleId', label: '规则ID', prop: textProp('规则ID', { default: '' }) },
            {
                key: 'params',
                label: '规则参数',
                prop: {
                    type: 'object',
                    default: {},
                    description: '应用于规则的参数',
                    setter: { type: 'json' },
                },
            },
        ], { fieldName: '', ruleId: '', params: {} })),
    ],
    'Gateway.Script': [
        propEntry('scriptType', enumProp('python | js', gatewayScriptTypeOptions, { default: 'js', setter: 'enum' })),
        propEntry('scriptText', {
            type: 'string',
            default: '',
            required: true,
            description: 'js/python 脚本，必须包含 runOpt(var bizModel) 函数',
            setter: {
                type: 'textarea',
            },
        }),
    ],
};
export function getFocusedProps(componentType) {
    return defineContractProps(gatewayFocusedProps[componentType]);
}
export function mergeGatewayNodeProps(props) {
    const focusedProps = defineContractProps(props);
    const focusedKeys = new Set(focusedProps.map((entry) => entry.key));
    const commonProps = defineContractProps(gatewayCommonNodeProps).filter((entry) => (!focusedKeys.has(entry.key)));
    return [...focusedProps, ...commonProps];
}
