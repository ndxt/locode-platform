import { message } from 'ant-design-vue'

// 注册所有 LogicFlow 事件监听
export const registerEvents = (lf, options = {}) => {
    const {
        onHistoryChange,
        onNodeClick,
        onNodeDblClick,
        onNodeDelete,
        onEdgeAdd,
        onEdgeDelete,
        onSelectionSelected,
        onSelectionChange
    } = options

    // 监听历史记录变化
    lf.on('history:change', () => {
        if (onHistoryChange) {
            onHistoryChange({
                canUndo: lf.history.undoAble(),
                canRedo: lf.history.redoAble(),
                graphData: lf.getGraphData()
            })
        }
    })

    // 监听节点点击
    lf.on('node:click', ({ data }) => {
        console.log('节点被点击:', data)
        if (onNodeClick) {
            onNodeClick(data)
        }
    })

    // 监听节点双击
    lf.on('node:dblclick', ({ data }) => {
        console.log('节点被双击:', data)
        message.info(`双击节点: ${data.properties?.tableName || data.id}`)
        if (onNodeDblClick) {
            onNodeDblClick(data)
        }
    })

    // 监听节点删除
    lf.on('node:delete', ({ data }) => {
        message.success('节点已删除')
        if (onNodeDelete) {
            onNodeDelete(data)
        }
    })

    // 监听边添加
    lf.on('edge:add', ({ data }) => {
        console.log('连线已添加:', data)
        message.success('连线已添加')
        if (onEdgeAdd) {
            onEdgeAdd(data)
        }
    })

    // 监听边删除
    lf.on('edge:delete', ({ data }) => {
        message.success('连线已删除')
        if (onEdgeDelete) {
            onEdgeDelete(data)
        }
    })

    // 监听选中
    lf.on('selection:selected', ({ data }) => {
        console.log('选中元素:', data)
        if (onSelectionSelected) {
            onSelectionSelected(data)
        }
    })

    // 追踪选中状态变化
    if (onSelectionChange) {
        const checkSelected = () => {
            setTimeout(() => {
                const { nodes, edges } = lf.getSelectElements()
                onSelectionChange({ hasNode: nodes.length > 0, hasEdge: edges.length > 0 })
            })
        }
        lf.on('node:click', checkSelected)
        lf.on('edge:click', checkSelected)
        lf.on('blank:click', () => onSelectionChange({ hasNode: false, hasEdge: false }))
        lf.on('selection:selected', checkSelected)
        lf.on('node:delete', checkSelected)
        lf.on('edge:delete', checkSelected)
    }
}
