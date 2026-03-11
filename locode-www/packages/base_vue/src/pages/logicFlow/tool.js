import { ref } from 'vue'
import { message } from 'ant-design-vue'
import store from '@/store'
import { getSnapshotCssRules } from '@/components/logic_flow/config.js'

let getLf, emits, nodeCounter = 0
export let isReversing = false
export let isPending = false
export let isDeletingNode = false
export const setPending = (v) => { isPending = v }

export const canUndo = ref(false)
export const canRedo = ref(false)
export const hasSelected = ref(false)
export const hasEdgeSelected = ref(false)
export const isFitView = ref(false)

export const initToolbar = (_getLf, _emits) => {
    getLf = _getLf
    emits = _emits
}

export const addTableNode = (tableData) => {
    const lf = getLf()
    if (!lf) return
    nodeCounter++
    const { tableName, tableLabelName, tableTag, metadataJson } = tableData || {}
    lf.addNode({
        id: tableName,
        type: 'T-node',
        x: 300 + (nodeCounter * 50),
        y: 200 + (nodeCounter * 50),
        properties: { tableName, tableLabelName, tableTag: tableTag || 'circle_1', metadataJson }
    })
}

export const addTableNodeAt = (tableData, x, y) => {
    const lf = getLf()
    if (!lf) return
    const { tableName, tableLabelName, tableTag, metadataJson } = tableData || {}
    lf.addNode({
        id: tableName,
        type: 'T-node', x, y,
        properties: { tableName, tableLabelName, tableTag: tableTag || 'circle_1', metadataJson }
    })
}

export const addTableNodes = (tableList) => {
    const lf = getLf()
    if (!lf) return
    const cols = 3
    const gapX = 400, gapY = 300
    const startX = 300, startY = 200
    tableList.forEach((tableData, i) => {
        nodeCounter++
        const col = i % cols, row = Math.floor(i / cols)
        const { tableName, tableLabelName, tableTag, metadataJson } = tableData || {}
        lf.addNode({
            id: tableName,
            type: 'T-node',
            x: startX + col * gapX,
            y: startY + row * gapY,
            properties: { tableName, tableLabelName, tableTag: tableTag || 'circle_1', metadataJson }
        })
    })
}

export const zoomIn = () => getLf().zoom(true)
export const zoomOut = () => getLf().zoom(false)

export const resetZoom = () => {
    const lf = getLf()
    lf.resetZoom()
    lf.fitView(100)
    isFitView.value = true
}

export const restoreZoom = () => {
    const lf = getLf()
    lf.resetZoom()
    lf.resetTranslate()
    isFitView.value = false
}

export const undo = () => getLf().undo()
export const redo = () => getLf().redo()

export const saveGraph = () => {
    const data = getLf().getGraphData()
    emits('save', data)
    message.success('保存成功')
}

export const exportJson = () => {
    const data = getLf().getGraphData()
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `logic-flow-${Date.now()}.json`
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
    message.success('导出JSON成功')
}

export const exportImage = () => {
    const lf = getLf()
    // 根据当前主题注入对应的 CSS
    lf.extension.snapshot.customCssRules = getSnapshotCssRules(store.getters.useDark)
    lf.getSnapshot()
    message.success('图片已下载')
}

export const reverseEdge = () => {
    const lf = getLf()
    const { edges } = lf.getSelectElements()
    if (!edges.length) {
        message.warning('请先选中要反转的连线')
        return
    }
    isReversing = true
    edges.forEach(edge => {
        const { id, type, sourceNodeId, targetNodeId, properties, text } = edge
        lf.deleteEdge(id)
        const newEdge = lf.addEdge({ type, sourceNodeId: targetNodeId, targetNodeId: sourceNodeId, properties, text })
        lf.selectElementById(newEdge.id)
    })
    isReversing = false
}

export const deleteSelected = () => {
    const lf = getLf()
    const { nodes, edges } = lf.getSelectElements()
    if (!nodes.length && !edges.length) {
        message.warning('请先选中要删除的节点或连线')
        return
    }
    edges.forEach(edge => lf.deleteEdge(edge.id))
    isDeletingNode = true
    nodes.forEach(node => lf.deleteNode(node.id))
    isDeletingNode = false
}
