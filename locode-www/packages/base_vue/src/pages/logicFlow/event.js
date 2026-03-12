import { message } from 'ant-design-vue'
import {
    isReversing, isPending, isDeletingNode, setPending, canUndo, canRedo, hasSelected, hasEdgeSelected
} from './toolbar.js'

const runtime = {
    emits: null,
    onNodeDblClick: null,
    onEdgeDblClick: null,
    onEdgeAdd: null,
    onNodeClick: null,
}

export const initEvents = (_emits, _onNodeDblClick, _onEdgeDblClick, _onEdgeAdd, _onNodeClick) => {
    runtime.emits = _emits
    runtime.onNodeDblClick = _onNodeDblClick
    runtime.onEdgeDblClick = _onEdgeDblClick
    runtime.onEdgeAdd = _onEdgeAdd
    runtime.onNodeClick = _onNodeClick
}

export const resetEvents = () => {
    runtime.emits = null
    runtime.onNodeDblClick = null
    runtime.onEdgeDblClick = null
    runtime.onEdgeAdd = null
    runtime.onNodeClick = null
}

export const registerEvents = (lf) => {
    const disposers = []
    const bind = (eventName, handler) => {
        lf.on(eventName, handler)
        disposers.push(() => lf.off(eventName, handler))
    }

    bind('history:change', () => {
        const undo = lf.history.undoAble()
        const redo = lf.history.redoAble()
        canUndo.value = undo
        canRedo.value = redo
        runtime.emits?.('change', lf.getGraphData())
    })

    bind('node:dbclick', ({ data }) => {
        runtime.onNodeDblClick?.(data)
    })

    bind('edge:dbclick', ({ data }) => {
        runtime.onEdgeDblClick?.(data)
    })

    bind('node:dnd-add', ({ data }) => {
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

    bind('node:delete', () => {
        if (!isPending) message.success('节点已删除')
    })

    bind('edge:add', ({ data }) => {
        if (!isReversing) {
            runtime.onEdgeAdd?.(data)
        }
    })

    bind('edge:delete', () => {
        if (!isReversing && !isPending && !isDeletingNode) message.success('连线已删除')
    })

    const checkSelected = () => {
        setTimeout(() => {
            const { nodes, edges } = lf.getSelectElements()
            hasSelected.value = nodes.length > 0 || edges.length > 0
            hasEdgeSelected.value = edges.length > 0
        })
    }
    bind('node:click', ({ data }) => {
        runtime.onNodeClick?.(data)
        checkSelected()
    })
    bind('edge:click', checkSelected)
    bind('blank:click', () => {
        hasSelected.value = false
        hasEdgeSelected.value = false
    })
    bind('selection:selected', checkSelected)
    bind('node:delete', checkSelected)
    bind('edge:delete', checkSelected)

    return () => disposers.forEach((dispose) => dispose())
}
