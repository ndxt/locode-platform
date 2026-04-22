import { COMPONENT_CONTRACT_V1_VERSION } from '../../types/contract';
export const unitFilterContract = {
    componentType: 'Gateway.UnitFilter',
    nodeType: 'unit-filter',
    displayNameKey: '单位筛选',
    category: 'gateway-system',
    icon: 'Filter',
    color: '#64748b',
    description: '按单位筛选',
    version: COMPONENT_CONTRACT_V1_VERSION,
    ports: {
        inputs: [{ id: 'params', label: '参数', dataType: 'object' }],
        outputs: [{ id: 'units', label: '单位列表', dataType: 'array' }],
    },
};
export const userFilterContract = {
    componentType: 'Gateway.UserFilter',
    nodeType: 'user-filter',
    displayNameKey: '用户筛选',
    category: 'gateway-system',
    icon: 'Filter',
    color: '#64748b',
    description: '按用户筛选',
    version: COMPONENT_CONTRACT_V1_VERSION,
    ports: {
        inputs: [{ id: 'params', label: '参数', dataType: 'object' }],
        outputs: [{ id: 'users', label: '用户列表', dataType: 'array' }],
    },
};
export const userManagerContract = {
    componentType: 'Gateway.UserManager',
    nodeType: 'user-manager',
    displayNameKey: '用户管理',
    category: 'gateway-system',
    icon: 'Users',
    color: '#3b82f6',
    description: '管理用户',
    version: COMPONENT_CONTRACT_V1_VERSION,
    ports: {
        inputs: [{ id: 'user', label: '用户', dataType: 'object' }],
        outputs: [{ id: 'result', label: '结果', dataType: 'object' }],
    },
};
export const unitManagerContract = {
    componentType: 'Gateway.UnitManager',
    nodeType: 'unit-manager',
    displayNameKey: '单位管理',
    category: 'gateway-system',
    icon: 'Building',
    color: '#3b82f6',
    description: '管理单位',
    version: COMPONENT_CONTRACT_V1_VERSION,
    ports: {
        inputs: [{ id: 'unit', label: '单位', dataType: 'object' }],
        outputs: [{ id: 'result', label: '结果', dataType: 'object' }],
    },
};
export const userRoleMContract = {
    componentType: 'Gateway.UserRoleM',
    nodeType: 'user-role-m',
    displayNameKey: '用户角色管理',
    category: 'gateway-system',
    icon: 'UserCheck',
    color: '#8b5cf6',
    description: '管理用户角色',
    version: COMPONENT_CONTRACT_V1_VERSION,
    ports: {
        inputs: [{ id: 'data', label: '数据', dataType: 'object' }],
        outputs: [{ id: 'result', label: '结果', dataType: 'object' }],
    },
};
export const userUnitMContract = {
    componentType: 'Gateway.UserUnitM',
    nodeType: 'user-unit-m',
    displayNameKey: '用户单位管理',
    category: 'gateway-system',
    icon: 'UserCheck',
    color: '#8b5cf6',
    description: '管理用户单位',
    version: COMPONENT_CONTRACT_V1_VERSION,
    ports: {
        inputs: [{ id: 'data', label: '数据', dataType: 'object' }],
        outputs: [{ id: 'result', label: '结果', dataType: 'object' }],
    },
};
export const userRoleQContract = {
    componentType: 'Gateway.UserRoleQ',
    nodeType: 'user-role-q',
    displayNameKey: '用户角色查询',
    category: 'gateway-system',
    icon: 'UserSearch',
    color: '#22c55e',
    description: '查询用户角色',
    version: COMPONENT_CONTRACT_V1_VERSION,
    ports: {
        inputs: [{ id: 'params', label: '参数', dataType: 'object' }],
        outputs: [{ id: 'roles', label: '角色列表', dataType: 'array' }],
    },
};
export const userUnitQContract = {
    componentType: 'Gateway.UserUnitQ',
    nodeType: 'user-unit-q',
    displayNameKey: '用户单位查询',
    category: 'gateway-system',
    icon: 'UserSearch',
    color: '#22c55e',
    description: '查询用户单位',
    version: COMPONENT_CONTRACT_V1_VERSION,
    ports: {
        inputs: [{ id: 'params', label: '参数', dataType: 'object' }],
        outputs: [{ id: 'units', label: '单位列表', dataType: 'array' }],
    },
};
export const dictionaryContract = {
    componentType: 'Gateway.Dictionary',
    nodeType: 'dictionary',
    displayNameKey: '字典',
    category: 'gateway-system',
    icon: 'Book',
    color: '#3b82f6',
    description: '数据字典操作',
    version: COMPONENT_CONTRACT_V1_VERSION,
    ports: {
        inputs: [{ id: 'params', label: '参数', dataType: 'object' }],
        outputs: [{ id: 'data', label: '数据', dataType: 'array' }],
    },
};
export const noticeContract = {
    componentType: 'Gateway.Notice',
    nodeType: 'notice',
    displayNameKey: '通知',
    category: 'gateway-system',
    icon: 'Bell',
    color: '#f59e0b',
    description: '发送通知',
    version: COMPONENT_CONTRACT_V1_VERSION,
    ports: {
        inputs: [{ id: 'notice', label: '通知', dataType: 'object' }],
        outputs: [{ id: 'result', label: '结果', dataType: 'object' }],
    },
};
export const logWriteContract = {
    componentType: 'Gateway.LogWrite',
    nodeType: 'log-write',
    displayNameKey: '日志写入',
    category: 'gateway-system',
    icon: 'FilePlus',
    color: '#64748b',
    description: '写入日志',
    version: COMPONENT_CONTRACT_V1_VERSION,
    ports: {
        inputs: [{ id: 'log', label: '日志', dataType: 'object' }],
        outputs: [{ id: 'result', label: '结果', dataType: 'object' }],
    },
};
export const logQueryContract = {
    componentType: 'Gateway.LogQuery',
    nodeType: 'log-query',
    displayNameKey: '日志查询',
    category: 'gateway-system',
    icon: 'FileSearch',
    color: '#22c55e',
    description: '查询日志',
    version: COMPONENT_CONTRACT_V1_VERSION,
    ports: {
        inputs: [{ id: 'params', label: '参数', dataType: 'object' }],
        outputs: [{ id: 'logs', label: '日志列表', dataType: 'array' }],
    },
};
export const serialNumberContract = {
    componentType: 'Gateway.SerialNumber',
    nodeType: 'serial-number',
    displayNameKey: '流水号',
    category: 'gateway-system',
    icon: 'Hash',
    color: '#3b82f6',
    description: '生成流水号',
    version: COMPONENT_CONTRACT_V1_VERSION,
    ports: {
        inputs: [{ id: 'params', label: '参数', dataType: 'object' }],
        outputs: [{ id: 'serialNo', label: '流水号', dataType: 'string' }],
    },
};
export const sessionDataContract = {
    componentType: 'Gateway.SessionData',
    nodeType: 'session-data',
    displayNameKey: '会话数据',
    category: 'gateway-system',
    icon: 'Database',
    color: '#64748b',
    description: '会话数据操作',
    version: COMPONENT_CONTRACT_V1_VERSION,
    ports: {
        inputs: [{ id: 'data', label: '数据', dataType: 'object' }],
        outputs: [{ id: 'result', label: '结果', dataType: 'object' }],
    },
};
export const workCalendarContract = {
    componentType: 'Gateway.WorkCalendar',
    nodeType: 'work-calendar',
    displayNameKey: '工作日历',
    category: 'gateway-system',
    icon: 'Calendar',
    color: '#3b82f6',
    description: '工作日历操作',
    version: COMPONENT_CONTRACT_V1_VERSION,
    ports: {
        inputs: [{ id: 'params', label: '参数', dataType: 'object' }],
        outputs: [{ id: 'calendar', label: '日历', dataType: 'object' }],
    },
};
// ---------------------------------------------------------------------------
// Exports
// ---------------------------------------------------------------------------
/** All built-in gateway node contracts */
