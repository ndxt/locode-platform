import { COMPONENT_CONTRACT_V1_VERSION, } from '../../../types/contract';
export const modalContract = {
    componentType: 'Modal',
    runtimeType: 'antd.Modal',
    category: 'feedback',
    icon: 'Layers2',
    version: COMPONENT_CONTRACT_V1_VERSION,
    props: {
        open: {
            type: 'boolean',
            allowExpression: true,
            required: true,
        },
        title: {
            type: 'any',
            allowExpression: true,
        },
        width: {
            type: 'any',
            allowExpression: true,
            description: '支持 number 或 string',
        },
        destroyOnClose: {
            type: 'boolean',
            default: false,
            allowExpression: true,
        },
        maskClosable: {
            type: 'boolean',
            default: true,
            allowExpression: true,
        },
        footer: {
            type: 'any',
            allowExpression: true,
            description: '支持 null/ReactNode',
        },
    },
    events: {
        onOk: {
            description: '点击底部「确定」按钮时触发',
            params: [{ name: 'event', type: 'MouseEvent' }],
        },
        onCancel: {
            description: '点击「取消」、遮罩关闭或右上角关闭时触发',
            params: [{ name: 'event', type: 'MouseEvent' }],
        },
    },
    slots: {
        footer: {
            description: '自定义底部区域',
            multiple: false,
        },
    },
    children: {
        type: 'mixed',
    },
};
