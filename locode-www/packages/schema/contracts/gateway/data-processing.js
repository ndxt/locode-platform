import { COMPONENT_CONTRACT_V1_VERSION } from '../../types/contract';
import { getFocusedProps } from './shared';
export const branchContract = {
    componentType: 'Gateway.Branch',
    nodeType: 'branch',
    displayNameKey: '条件分支',
    category: 'gateway-flow',
    icon: 'GitBranch',
    color: '#ec4899',
    description: '根据条件走不同路径',
    version: COMPONENT_CONTRACT_V1_VERSION,
    props: getFocusedProps('Gateway.Branch'),
    ports: {
        inputs: [
            { id: 'condition', label: '条件', dataType: 'any' },
        ],
        outputs: [
            { id: 'true', label: '是', dataType: 'any' },
            { id: 'false', label: '否', dataType: 'any' },
        ],
    },
};
export const defineDataContract = {
    componentType: 'Gateway.DefineData',
    nodeType: 'define-data',
    displayNameKey: '定义数据',
    category: 'gateway-data-proc',
    icon: 'FileCode',
    color: '#a855f7',
    description: '根据描述语言生成一个新的数据集',
    version: COMPONENT_CONTRACT_V1_VERSION,
    props: getFocusedProps('Gateway.DefineData'),
    ports: {
        inputs: [],
        outputs: [{ id: 'output', label: '数据集', dataType: 'object' }],
    },
};
export const mapContract = {
    componentType: 'Gateway.Map',
    nodeType: 'map',
    displayNameKey: '字段映射',
    category: 'gateway-data-proc',
    icon: 'ArrowLeftRight',
    color: '#a855f7',
    description: '将数据集中的内容通过表达式映射生成新的数据集',
    version: COMPONENT_CONTRACT_V1_VERSION,
    ports: {
        inputs: [{ id: 'input', label: '输入', dataType: 'array' }],
        outputs: [{ id: 'output', label: '输出', dataType: 'array' }],
    },
};
export const filterContract = {
    componentType: 'Gateway.Filter',
    nodeType: 'filter',
    displayNameKey: '数据筛选',
    category: 'gateway-data-proc',
    icon: 'Filter',
    color: '#a855f7',
    description: '通过对指定数据集的数据筛选，生成新的数据集',
    version: COMPONENT_CONTRACT_V1_VERSION,
    props: getFocusedProps('Gateway.Filter'),
    ports: {
        inputs: [{ id: 'input', label: '输入', dataType: 'array' }],
        outputs: [{ id: 'output', label: '输出', dataType: 'array' }],
    },
};
export const appendContract = {
    componentType: 'Gateway.Append',
    nodeType: 'append',
    displayNameKey: '添加字段',
    category: 'gateway-data-proc',
    icon: 'PlusSquare',
    color: '#a855f7',
    description: '在指定的数据集中添加新的属性或修改属性',
    version: COMPONENT_CONTRACT_V1_VERSION,
    props: getFocusedProps('Gateway.Append'),
    ports: {
        inputs: [{ id: 'input', label: '输入', dataType: 'array' }],
        outputs: [{ id: 'output', label: '输出', dataType: 'array' }],
    },
};
export const desensitizeContract = {
    componentType: 'Gateway.Desensitize',
    nodeType: 'desensitize',
    displayNameKey: '数据脱敏',
    category: 'gateway-data-proc',
    icon: 'EyeOff',
    color: '#a855f7',
    description: '对数据中的敏感数据进行脱敏操作',
    version: COMPONENT_CONTRACT_V1_VERSION,
    ports: {
        inputs: [{ id: 'input', label: '输入', dataType: 'array' }],
        outputs: [{ id: 'output', label: '输出', dataType: 'array' }],
    },
};
export const assignmentContract = {
    componentType: 'Gateway.Assignment',
    nodeType: 'assignment',
    displayNameKey: '数据赋值',
    category: 'gateway-data-proc',
    icon: 'Equal',
    color: '#a855f7',
    description: '给一个已存在的数据集进行赋值',
    version: COMPONENT_CONTRACT_V1_VERSION,
    ports: {
        inputs: [{ id: 'input', label: '输入', dataType: 'any' }],
        outputs: [{ id: 'output', label: '输出', dataType: 'any' }],
    },
};
export const checkContract = {
    componentType: 'Gateway.Check',
    nodeType: 'check',
    displayNameKey: '数据校验',
    category: 'gateway-data-proc',
    icon: 'ShieldCheck',
    color: '#a855f7',
    description: '对数据集中的数据按照规则进行校验，返回校验不通过的数据和错误信息',
    version: COMPONENT_CONTRACT_V1_VERSION,
    props: getFocusedProps('Gateway.Check'),
    ports: {
        inputs: [{ id: 'input', label: '输入', dataType: 'array' }],
        outputs: [{ id: 'output', label: '输出', dataType: 'array' }],
    },
};
export const statContract = {
    componentType: 'Gateway.Stat',
    nodeType: 'stat',
    displayNameKey: '分组统计',
    category: 'gateway-data-proc',
    icon: 'BarChart2',
    color: '#a855f7',
    description: '对列表数据集进行分组统计，类似 SQL 的 GROUP BY',
    version: COMPONENT_CONTRACT_V1_VERSION,
    ports: {
        inputs: [{ id: 'input', label: '输入', dataType: 'array' }],
        outputs: [{ id: 'output', label: '统计结果', dataType: 'array' }],
    },
};
export const interLineContract = {
    componentType: 'Gateway.InterLine',
    nodeType: 'inter-line',
    displayNameKey: '跨行计算',
    category: 'gateway-data-proc',
    icon: 'Rows',
    color: '#a855f7',
    description: '类似 Oracle lag/lead 函数，在同一分组中按排序进行跨行操作',
    version: COMPONENT_CONTRACT_V1_VERSION,
    ports: {
        inputs: [{ id: 'input', label: '输入', dataType: 'array' }],
        outputs: [{ id: 'output', label: '输出', dataType: 'array' }],
    },
};
export const crossTableContract = {
    componentType: 'Gateway.CrossTable',
    nodeType: 'cross-table',
    displayNameKey: '交叉制表',
    category: 'gateway-data-proc',
    icon: 'Table',
    color: '#a855f7',
    description: '交叉制表，主要功能是行转列',
    version: COMPONENT_CONTRACT_V1_VERSION,
    ports: {
        inputs: [{ id: 'input', label: '输入', dataType: 'array' }],
        outputs: [{ id: 'output', label: '输出', dataType: 'array' }],
    },
};
export const sortContract = {
    componentType: 'Gateway.Sort',
    nodeType: 'sort',
    displayNameKey: '数据排序',
    category: 'gateway-data-proc',
    icon: 'ArrowUpDown',
    color: '#a855f7',
    description: '将指定的数据根据排序字段进行排序',
    version: COMPONENT_CONTRACT_V1_VERSION,
    ports: {
        inputs: [{ id: 'input', label: '输入', dataType: 'array' }],
        outputs: [{ id: 'output', label: '输出', dataType: 'array' }],
    },
};
export const sortAsTreeContract = {
    componentType: 'Gateway.SortAsTree',
    nodeType: 'sort-as-tree',
    displayNameKey: '树形排序',
    category: 'gateway-data-proc',
    icon: 'Network',
    color: '#a855f7',
    description: '按照父子关系进行树形排序，生成深度优先遍历的列表',
    version: COMPONENT_CONTRACT_V1_VERSION,
    ports: {
        inputs: [{ id: 'input', label: '输入', dataType: 'array' }],
        outputs: [{ id: 'output', label: '输出', dataType: 'array' }],
    },
};
export const toTreeContract = {
    componentType: 'Gateway.ToTree',
    nodeType: 'to-tree',
    displayNameKey: '生成树形',
    category: 'gateway-data-proc',
    icon: 'GitFork',
    color: '#a855f7',
    description: '将列表数据转换为树形结构的数据集',
    version: COMPONENT_CONTRACT_V1_VERSION,
    ports: {
        inputs: [{ id: 'input', label: '输入', dataType: 'array' }],
        outputs: [{ id: 'output', label: '树形数据', dataType: 'array' }],
    },
};
export const joinContract = {
    componentType: 'Gateway.Join',
    nodeType: 'join',
    displayNameKey: '数据关联',
    category: 'gateway-data-proc',
    icon: 'Link',
    color: '#a855f7',
    description: '类似数据库 JOIN 操作，对两个数据集进行左右连接',
    version: COMPONENT_CONTRACT_V1_VERSION,
    ports: {
        inputs: [
            { id: 'left', label: '主数据集', dataType: 'array' },
            { id: 'right', label: '从数据集', dataType: 'array' },
        ],
        outputs: [{ id: 'output', label: '输出', dataType: 'array' }],
    },
};
export const unionContract = {
    componentType: 'Gateway.Union',
    nodeType: 'union',
    displayNameKey: '数据合并',
    category: 'gateway-data-proc',
    icon: 'Merge',
    color: '#a855f7',
    description: '把两个数据集合并成一个新的数据集',
    version: COMPONENT_CONTRACT_V1_VERSION,
    ports: {
        inputs: [
            { id: 'left', label: '数据集 A', dataType: 'array' },
            { id: 'right', label: '数据集 B', dataType: 'array' },
        ],
        outputs: [{ id: 'output', label: '输出', dataType: 'array' }],
    },
};
export const intersectContract = {
    componentType: 'Gateway.Intersect',
    nodeType: 'intersect',
    displayNameKey: '数据交集',
    category: 'gateway-data-proc',
    icon: 'Combine',
    color: '#a855f7',
    description: '求出两个集合的交集数据，按主键比较',
    version: COMPONENT_CONTRACT_V1_VERSION,
    ports: {
        inputs: [
            { id: 'left', label: '数据集 A', dataType: 'array' },
            { id: 'right', label: '数据集 B', dataType: 'array' },
        ],
        outputs: [{ id: 'output', label: '交集', dataType: 'array' }],
    },
};
export const minusContract = {
    componentType: 'Gateway.Minus',
    nodeType: 'minus',
    displayNameKey: '数据差集',
    category: 'gateway-data-proc',
    icon: 'Minus',
    color: '#a855f7',
    description: '求两个集合的差集数据，筛选主数据中主键不在从数据集中的记录',
    version: COMPONENT_CONTRACT_V1_VERSION,
    ports: {
        inputs: [
            { id: 'main', label: '主数据集', dataType: 'array' },
            { id: 'sub', label: '从数据集', dataType: 'array' },
        ],
        outputs: [{ id: 'output', label: '差集', dataType: 'array' }],
    },
};
export const compareContract = {
    componentType: 'Gateway.Compare',
    nodeType: 'compare',
    displayNameKey: '数据比较',
    category: 'gateway-data-proc',
    icon: 'GitCompare',
    color: '#a855f7',
    description: '比较两个数据集之间的变化',
    version: COMPONENT_CONTRACT_V1_VERSION,
    ports: {
        inputs: [
            { id: 'old', label: '旧数据集', dataType: 'array' },
            { id: 'new', label: '新数据集', dataType: 'array' },
        ],
        outputs: [{ id: 'output', label: '比较结果', dataType: 'object' }],
    },
};
export const scriptContract = {
    componentType: 'Gateway.Script',
    nodeType: 'script',
    displayNameKey: 'JS 脚本',
    category: 'gateway-data-proc',
    icon: 'Code',
    color: '#a855f7',
    description: '利用 Nashorn（Java 嵌入式 JavaScript 引擎）通过 JS 脚本进行处理',
    version: COMPONENT_CONTRACT_V1_VERSION,
    props: getFocusedProps('Gateway.Script'),
    ports: {
        inputs: [{ id: 'input', label: '输入', dataType: 'any' }],
        outputs: [{ id: 'output', label: '输出', dataType: 'any' }],
    },
};
export const encryptContract = {
    componentType: 'Gateway.Encrypt',
    nodeType: 'encrypt',
    displayNameKey: '数据加密',
    category: 'gateway-data-proc',
    icon: 'Lock',
    color: '#a855f7',
    description: '对数据进行对称加密',
    version: COMPONENT_CONTRACT_V1_VERSION,
    ports: {
        inputs: [{ id: 'input', label: '输入', dataType: 'any' }],
        outputs: [{ id: 'output', label: '加密结果', dataType: 'any' }],
    },
};
export const decipherContract = {
    componentType: 'Gateway.Decipher',
    nodeType: 'decipher',
    displayNameKey: '数据解密',
    category: 'gateway-data-proc',
    icon: 'Unlock',
    color: '#a855f7',
    description: '对数据进行解密',
    version: COMPONENT_CONTRACT_V1_VERSION,
    ports: {
        inputs: [{ id: 'input', label: '输入', dataType: 'any' }],
        outputs: [{ id: 'output', label: '解密结果', dataType: 'any' }],
    },
};
export const signatureContract = {
    componentType: 'Gateway.Signature',
    nodeType: 'signature',
    displayNameKey: '数字签名',
    category: 'gateway-data-proc',
    icon: 'PenTool',
    color: '#a855f7',
    description: '对文件或数据进行数字签名与验签，支持 SM2_WITH_SM3 算法',
    version: COMPONENT_CONTRACT_V1_VERSION,
    ports: {
        inputs: [{ id: 'input', label: '输入', dataType: 'any' }],
        outputs: [{ id: 'output', label: '签名结果', dataType: 'any' }],
    },
};
// ---------------------------------------------------------------------------
// ES / Redis Contracts
// ---------------------------------------------------------------------------
