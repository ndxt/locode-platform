import { COMPONENT_CONTRACT_V1_VERSION } from '../../types/contract';
import { getFocusedProps } from './shared';
export const sqlQueryContract = {
    componentType: 'Gateway.SqlQuery',
    nodeType: 'sql-query',
    displayNameKey: 'SQL 查询',
    category: 'gateway-database',
    icon: 'Database',
    color: '#f59e0b',
    description: '执行 SQL 查询语句',
    version: COMPONENT_CONTRACT_V1_VERSION,
    props: getFocusedProps('Gateway.SqlQuery'),
    ports: {
        inputs: [
            { id: 'params', label: '查询参数', dataType: 'object' },
        ],
        outputs: [
            { id: 'rows', label: '结果集', dataType: 'array' },
        ],
    },
};
export const queryContract = {
    componentType: 'Gateway.Query',
    nodeType: 'query',
    displayNameKey: '元数据查询',
    category: 'gateway-database',
    icon: 'Search',
    color: '#f59e0b',
    description: '根据元数据对象查询，支持单个对象查询和列表查询',
    version: COMPONENT_CONTRACT_V1_VERSION,
    props: getFocusedProps('Gateway.Query'),
    ports: {
        inputs: [{ id: 'params', label: '查询参数', dataType: 'object' }],
        outputs: [{ id: 'result', label: '查询结果', dataType: 'any' }],
    },
};
export const updateContract = {
    componentType: 'Gateway.Update',
    nodeType: 'update',
    displayNameKey: '元数据更新',
    category: 'gateway-database',
    icon: 'PenLine',
    color: '#f59e0b',
    description: '根据元数据中的表结构自动更新数据库，支持级联更新',
    version: COMPONENT_CONTRACT_V1_VERSION,
    props: getFocusedProps('Gateway.Update'),
    ports: {
        inputs: [{ id: 'data', label: '数据', dataType: 'object' }],
        outputs: [{ id: 'result', label: '更新结果', dataType: 'object' }],
    },
};
export const sqlRunContract = {
    componentType: 'Gateway.SqlRun',
    nodeType: 'sql-run',
    displayNameKey: 'SQL 执行',
    category: 'gateway-database',
    icon: 'Play',
    color: '#f59e0b',
    description: '执行 update、insert、delete 或存储过程调用',
    version: COMPONENT_CONTRACT_V1_VERSION,
    props: getFocusedProps('Gateway.SqlRun'),
    ports: {
        inputs: [{ id: 'params', label: '参数', dataType: 'object' }],
        outputs: [{ id: 'result', label: '执行结果', dataType: 'object' }],
    },
};
export const sqlWriteContract = {
    componentType: 'Gateway.SqlWrite',
    nodeType: 'sql-write',
    displayNameKey: 'SQL 写入',
    category: 'gateway-database',
    icon: 'DatabaseZap',
    color: '#f59e0b',
    description: '将指定的数据写入到关系型数据库的特定表中',
    version: COMPONENT_CONTRACT_V1_VERSION,
    ports: {
        inputs: [{ id: 'data', label: '数据', dataType: 'array' }],
        outputs: [{ id: 'result', label: '写入结果', dataType: 'object' }],
    },
};
export const commitContract = {
    componentType: 'Gateway.Commit',
    nodeType: 'commit',
    displayNameKey: '事务提交',
    category: 'gateway-database',
    icon: 'CheckCircle',
    color: '#f59e0b',
    description: '手动事务操作，支持提交或回滚数据库操作',
    version: COMPONENT_CONTRACT_V1_VERSION,
    ports: {
        inputs: [{ id: 'input', label: '输入', dataType: 'any' }],
        outputs: [{ id: 'output', label: '输出', dataType: 'any' }],
    },
};
// ---------------------------------------------------------------------------
// HTTP / Module contracts
// ---------------------------------------------------------------------------
export const esQueryContract = {
    componentType: 'Gateway.EsQuery',
    nodeType: 'es-query',
    displayNameKey: 'ES 查询',
    category: 'gateway-data',
    icon: 'Database',
    color: '#10b981',
    description: '执行 Elasticsearch 查询',
    version: COMPONENT_CONTRACT_V1_VERSION,
    ports: {
        inputs: [{ id: 'params', label: '查询参数', dataType: 'object' }],
        outputs: [{ id: 'result', label: '查询结果', dataType: 'array' }],
    },
};
export const esWriteContract = {
    componentType: 'Gateway.EsWrite',
    nodeType: 'es-write',
    displayNameKey: 'ES 写入',
    category: 'gateway-data',
    icon: 'Database',
    color: '#10b981',
    description: '写入数据到 Elasticsearch',
    version: COMPONENT_CONTRACT_V1_VERSION,
    ports: {
        inputs: [{ id: 'data', label: '数据', dataType: 'object' }],
        outputs: [{ id: 'result', label: '写入结果', dataType: 'object' }],
    },
};
export const redisReadContract = {
    componentType: 'Gateway.RedisRead',
    nodeType: 'redis-read',
    displayNameKey: 'Redis 读取',
    category: 'gateway-data',
    icon: 'Database',
    color: '#f97316',
    description: '从 Redis 读取数据',
    version: COMPONENT_CONTRACT_V1_VERSION,
    ports: {
        inputs: [{ id: 'key', label: '键', dataType: 'string' }],
        outputs: [{ id: 'value', label: '值', dataType: 'any' }],
    },
};
export const redisWriteContract = {
    componentType: 'Gateway.RedisWrite',
    nodeType: 'redis-write',
    displayNameKey: 'Redis 写入',
    category: 'gateway-data',
    icon: 'Database',
    color: '#f97316',
    description: '写入数据到 Redis',
    version: COMPONENT_CONTRACT_V1_VERSION,
    ports: {
        inputs: [{ id: 'data', label: '数据', dataType: 'object' }],
        outputs: [{ id: 'result', label: '写入结果', dataType: 'object' }],
    },
};
// ---------------------------------------------------------------------------
// File Contracts
// ---------------------------------------------------------------------------
