import { COMPONENT_CONTRACT_V1_VERSION } from '../../types/contract';
import { getFocusedProps } from './shared';
export const loopStartContract = {
    componentType: 'Gateway.LoopStart',
    nodeType: 'loop-start',
    displayNameKey: '开始循环',
    category: 'gateway-flow',
    icon: 'Play',
    color: '#14b8a6',
    description: '开始遍历数组或集合，并把当前项送入循环体',
    version: COMPONENT_CONTRACT_V1_VERSION,
    props: getFocusedProps('Gateway.LoopStart'),
    ports: {
        inputs: [
            { id: 'items', label: '数据集', dataType: 'array' },
        ],
        outputs: [
            { id: 'item', label: '当前项', dataType: 'any' },
        ],
    },
};
export const loopEndContract = {
    componentType: 'Gateway.LoopEnd',
    nodeType: 'loop-end',
    displayNameKey: '结束循环',
    category: 'gateway-flow',
    icon: 'Square',
    color: '#0f766e',
    description: '结束当前循环体并输出汇总结果',
    version: COMPONENT_CONTRACT_V1_VERSION,
    ports: {
        inputs: [
            { id: 'input', label: '输入', dataType: 'any' },
        ],
        outputs: [
            { id: 'output', label: '输出', dataType: 'any' },
        ],
    },
};
export const loopBreakContract = {
    componentType: 'Gateway.LoopBreak',
    nodeType: 'loop-break',
    displayNameKey: '跳出循环',
    category: 'gateway-flow',
    icon: 'LogOut',
    color: '#0f766e',
    description: '提前结束循环并跳到循环外继续执行',
    version: COMPONENT_CONTRACT_V1_VERSION,
    props: getFocusedProps('Gateway.LoopBreak'),
    ports: {
        inputs: [
            { id: 'input', label: '输入', dataType: 'any' },
        ],
        outputs: [
            { id: 'output', label: '输出', dataType: 'any' },
        ],
    },
};
export const loopContinueContract = {
    componentType: 'Gateway.LoopContinue',
    nodeType: 'loop-continue',
    displayNameKey: '继续循环',
    category: 'gateway-flow',
    icon: 'SkipForward',
    color: '#0f766e',
    description: '跳过当前剩余步骤，直接进入下一次循环',
    version: COMPONENT_CONTRACT_V1_VERSION,
    props: getFocusedProps('Gateway.LoopContinue'),
    ports: {
        inputs: [
            { id: 'input', label: '输入', dataType: 'any' },
        ],
        outputs: [
            { id: 'output', label: '输出', dataType: 'any' },
        ],
    },
};
// ---------------------------------------------------------------------------
// Database contracts
// ---------------------------------------------------------------------------
