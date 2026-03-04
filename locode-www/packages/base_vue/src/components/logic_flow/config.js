// LogicFlow 配置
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
    grid: {
        size: 20,
        visible: true,
        type: 'dot',
        config: {
            color: '#ababab',
            thickness: 1,
        }
    },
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
