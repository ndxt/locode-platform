// LogicFlow 配置
const light = {
    background: { backgroundColor: '#EDEFF3' },
    style: {
        baseEdge: { stroke: '#999' },
        edgeText: { background: { fill: '#EDEFF3' } },
    },
}
const dark = {
    background: { backgroundColor: '#1a1a1a' },
    style: {
        baseEdge: { stroke: '#666' },
        edgeText: { background: { fill: '#1a1a1a' } },
    },
}

export const logicFlowConfig = {
    stopScrollGraph: true,
    nodeTextEdit: false,
    edgeTextEdit: false,
    autoExpand: false,
    adjustEdgeStartAndEnd: true,
    background: {
        backgroundColor: '#EDEFF3'
    },
    keyboard: {
        enabled: true
    },
    grid: false,
    style: {
        baseEdge: {
            stroke: '#999',
            strokeWidth: 2,
            hover: {
                stroke: '#2D55FF'
            },
        },
        outline: {
            strokeWidth: 2,
            stroke: '#2D55FF',
            hover: {
                stroke: '#2D55FF'
            },
        },
        edgeText: {
            fontSize: 14,
            overflowMode: 'autoWrap',
            background: {
                fill: '#EDEFF3',
            },
        },
    },
}

export const themeConfig = { light, dark }
