import { ref } from 'vue'
import { message } from 'ant-design-vue'

export function useToolbar(getLf, emits) {
    const canUndo = ref(false)
    const canRedo = ref(false)
    const hasSelected = ref(false)
    const hasEdgeSelected = ref(false)
    const isFitView = ref(false)
    let nodeCounter = 0

    const addTableNode = (tableData) => {
        const lf = getLf()
        if (!lf) return
        nodeCounter++
        const { tableName, tableLabelName, tableTag, metadataJson } = tableData || {}
        lf.addNode({
            type: 'T-node',
            x: 300 + (nodeCounter * 50),
            y: 200 + (nodeCounter * 50),
            properties: { tableName, tableLabelName, tableTag: tableTag || 'circle_1', metadataJson }
        })
    }

    const zoomIn = () => getLf().zoom(true)
    const zoomOut = () => getLf().zoom(false)

    const resetZoom = () => {
        const lf = getLf()
        lf.resetZoom()
        lf.fitView(20)
        isFitView.value = true
    }

    const restoreZoom = () => {
        const lf = getLf()
        lf.resetZoom()
        lf.resetTranslate()
        isFitView.value = false
    }

    const undo = () => getLf().undo()
    const redo = () => getLf().redo()

    const saveGraph = () => {
        const data = getLf().getGraphData()
        emits('save', data)
        message.success('保存成功')
    }

    const exportJson = () => {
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

    const exportImage = () => {
        getLf().getSnapshot()
        message.success('图片已下载')
    }

    const reverseEdge = () => {
        const lf = getLf()
        const { edges } = lf.getSelectElements()
        if (!edges.length) {
            message.warning('请先选中要反转的连线')
            return
        }
        edges.forEach(edge => {
            const { id, type, sourceNodeId, targetNodeId, properties, text } = edge
            lf.deleteEdge(id)
            const newEdge = lf.addEdge({ type, sourceNodeId: targetNodeId, targetNodeId: sourceNodeId, properties, text })
            lf.selectElementById(newEdge.id)
        })
        message.success(`已反转 ${edges.length} 条连线`)
    }

    const deleteSelected = () => {
        const lf = getLf()
        const { nodes, edges } = lf.getSelectElements()
        if (!nodes.length && !edges.length) {
            message.warning('请先选中要删除的节点或连线')
            return
        }
        edges.forEach(edge => lf.deleteEdge(edge.id))
        nodes.forEach(node => lf.deleteNode(node.id))
        message.success(`已删除 ${nodes.length} 个节点、${edges.length} 条连线`)
    }

    const onHistoryChange = ({ canUndo: undo, canRedo: redo, graphData }) => {
        canUndo.value = undo
        canRedo.value = redo
        emits('change', graphData)
    }

    const onSelectionChange = ({ hasNode, hasEdge }) => {
        hasSelected.value = hasNode || hasEdge
        hasEdgeSelected.value = hasEdge
    }

    return {
        canUndo, canRedo, hasSelected, hasEdgeSelected, isFitView,
        addTableNode, zoomIn, zoomOut, resetZoom, restoreZoom, undo, redo,
        saveGraph, exportJson, exportImage, reverseEdge, deleteSelected,
        onHistoryChange, onSelectionChange
    }
}
