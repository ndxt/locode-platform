import { COMPONENT_CONTRACT_V1_VERSION } from '../../types/contract';
import { getFocusedProps } from './shared';
export const startContract = {
    componentType: 'Gateway.Start',
    nodeType: 'start',
    displayNameKey: '开始',
    category: 'gateway-endpoints',
    icon: 'Play',
    color: '#10b981',
    description: 'API 入口节点，接收请求参数',
    version: COMPONENT_CONTRACT_V1_VERSION,
    maxInstances: 1,
    props: getFocusedProps('Gateway.Start'),
    ports: {
        inputs: [],
        outputs: [
            { id: 'request', label: '请求参数', dataType: 'object' },
        ],
    },
};
export const endContract = {
    componentType: 'Gateway.End',
    nodeType: 'end',
    displayNameKey: '返回结果',
    category: 'gateway-endpoints',
    icon: 'Square',
    color: '#ef4444',
    description: 'API 出口节点，返回执行结果',
    version: COMPONENT_CONTRACT_V1_VERSION,
    props: getFocusedProps('Gateway.End'),
    ports: {
        inputs: [
            { id: 'result', label: '返回值', dataType: 'any' },
        ],
        outputs: [],
    },
};
export const dataDefinitionContract = {
    componentType: 'Gateway.DataDefinition',
    nodeType: 'data-definition',
    displayNameKey: '数据定义',
    category: 'gateway-data',
    icon: 'Variable',
    color: '#a855f7',
    description: '定义变量、常量或数据转换',
    version: COMPONENT_CONTRACT_V1_VERSION,
    props: getFocusedProps('Gateway.DataDefinition'),
    ports: {
        inputs: [
            { id: 'input', label: '输入', dataType: 'any' },
        ],
        outputs: [
            { id: 'output', label: '输出', dataType: 'object' },
        ],
    },
};
export const metadataContract = {
    componentType: 'Gateway.Metadata',
    nodeType: 'metadata',
    displayNameKey: '元数据',
    category: 'gateway-data',
    icon: 'FileJson',
    color: '#06b6d4',
    description: '定义元数据信息',
    version: COMPONENT_CONTRACT_V1_VERSION,
    ports: {
        inputs: [],
        outputs: [
            { id: 'metadata', label: '元数据', dataType: 'object' },
        ],
    },
};
export const httpContract = {
    componentType: 'Gateway.Http',
    nodeType: 'http',
    displayNameKey: 'HTTP 请求',
    category: 'gateway-http',
    icon: 'Globe',
    color: '#3b82f6',
    description: '调用第三方 HTTP(S) REST 服务',
    version: COMPONENT_CONTRACT_V1_VERSION,
    ports: {
        inputs: [{ id: 'request', label: '请求参数', dataType: 'object' }],
        outputs: [{ id: 'response', label: '响应结果', dataType: 'object' }],
    },
};
export const callModuleContract = {
    componentType: 'Gateway.CallModule',
    nodeType: 'call-module',
    displayNameKey: '调用模块',
    category: 'gateway-http',
    icon: 'Blocks',
    color: '#3b82f6',
    description: '调用指定子 API 并返回结果数据集',
    version: COMPONENT_CONTRACT_V1_VERSION,
    props: getFocusedProps('Gateway.CallModule'),
    ports: {
        inputs: [{ id: 'params', label: '调用参数', dataType: 'object' }],
        outputs: [{ id: 'result', label: '返回结果', dataType: 'any' }],
    },
};
// ---------------------------------------------------------------------------
// Data processing contracts
// ---------------------------------------------------------------------------
