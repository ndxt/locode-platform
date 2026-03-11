import { message } from 'ant-design-vue'
import {
    isReversing, isPending, isDeletingNode, setPending, canUndo, canRedo, hasSelected, hasEdgeSelected
} from './tool.js'

let emits, onNodeDblClick, onEdgeDblClick, onEdgeAdd, onNodeClick

export const initEvents = (_emits, _onNodeDblClick, _onEdgeDblClick, _onEdgeAdd, _onNodeClick) => {
    emits = _emits
    onNodeDblClick = _onNodeDblClick
    onEdgeDblClick = _onEdgeDblClick
    onEdgeAdd = _onEdgeAdd
    onNodeClick = _onNodeClick
}

export const registerEvents = (lf) => {
    lf.on('history:change', () => {
        const undo = lf.history.undoAble()
        const redo = lf.history.redoAble()
        canUndo.value = undo
        canRedo.value = redo
        emits('change', lf.getGraphData())
    })

    lf.on('node:dbclick', ({ data }) => {
        if (onNodeDblClick) onNodeDblClick(data)
    })

    lf.on('edge:dbclick', ({ data }) => {
        if (onEdgeDblClick) onEdgeDblClick(data)
    })

    lf.on('node:dnd-add', ({ data }) => {
        const tableName = data.properties?.tableName
        if (!tableName) return
        const { nodes } = lf.getGraphData()
        const existing = nodes.find(n => n.id !== data.id && n.properties?.tableName === tableName)
        if (existing) {
            setPending(true)
            lf.deleteNode(data.id)
            setPending(false)
            message.info('表已存在，已定位节点')
            lf.selectElementById(existing.id)
            lf.focusOn({ id: existing.id })
        }
    })

    lf.on('node:delete', () => {
        if (!isPending) message.success('节点已删除')
    })

    lf.on('edge:add', ({ data }) => {
        if (!isReversing) {
            if (onEdgeAdd) onEdgeAdd(data)
        }
    })

    lf.on('edge:delete', () => {
        if (!isReversing && !isPending && !isDeletingNode) message.success('连线已删除')
    })

    const checkSelected = () => {
        setTimeout(() => {
            const { nodes, edges } = lf.getSelectElements()
            hasSelected.value = nodes.length > 0 || edges.length > 0
            hasEdgeSelected.value = edges.length > 0
        })
    }
    lf.on('node:click', ({ data }) => {
        if (onNodeClick) onNodeClick(data)
        checkSelected()
    })
    lf.on('edge:click', checkSelected)
    lf.on('blank:click', () => {
        hasSelected.value = false
        hasEdgeSelected.value = false
    })
    lf.on('selection:selected', checkSelected)
    lf.on('node:delete', checkSelected)
    lf.on('edge:delete', checkSelected)
}
