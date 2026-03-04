<template>
    <div class="logic_flow_wrapper">
        <div class="logic_flow_tool">
            <a-space>
                <SetTable fromLF @ok="addTableNode" />
                <a-tooltip title="反转引用"><SwapOutlined @click="reverseEdge" :class="{ disabled: !hasEdgeSelected }" /></a-tooltip>
                <a-divider type="vertical" />
                <a-tooltip title="放大"><ZoomInOutlined @click="zoomIn" /></a-tooltip>
                <a-tooltip title="缩小"><ZoomOutOutlined @click="zoomOut" /></a-tooltip>
                <a-tooltip :title="isFitView ? '恢复缩放' : '适应画布'">
                    <CompressOutlined v-if="isFitView" @click="restoreZoom" />
                    <ExpandOutlined v-else @click="resetZoom" />
                </a-tooltip>
                <a-divider type="vertical" />
                <a-tooltip title="撤销"><UndoOutlined @click="undo" :class="{ disabled: !canUndo }" /></a-tooltip>
                <a-tooltip title="重做"><RedoOutlined @click="redo" :class="{ disabled: !canRedo }" /></a-tooltip>
                <a-divider type="vertical" />
                <a-tooltip title="保存"><SaveOutlined @click="saveGraph" /></a-tooltip>
                <a-tooltip title="导出JSON"><ExportOutlined @click="exportJson" /></a-tooltip>
                <a-tooltip title="导出图片"><PictureOutlined @click="exportImage" /></a-tooltip>
                <a-divider type="vertical" />
                <a-tooltip title="删除选中"><DeleteOutlined @click="deleteSelected" :class="{ disabled: !hasSelected }" style="color: #ff4d4f" /></a-tooltip>
            </a-space>
        </div>
        <div :id="id" class="logic_flow"></div>
    </div>
</template>

<script setup>
import './style.less'
import { onMounted, onBeforeUnmount } from 'vue'
import LogicFlow from '@logicflow/core'
import { InsertNodeInPolyline, Snapshot, SelectionSelect } from '@logicflow/extension'
import { NodeModel, NodeView } from './node.js'
import { EdgeModel, EdgeView } from './edge.js'
import { logicFlowConfig } from './config.js'
import { registerEvents } from './event.js'
import { useToolbar } from './tool.js'
import SetTable from '@/pages/database/operation/setTable.vue'
import '@logicflow/core/dist/index.css'
import '@logicflow/extension/lib/index.css'

const props = defineProps({
    id: { type: String, default: 'logic_flow_id' },
    data: { type: Object, default: null }
})
const emits = defineEmits(['save', 'change'])

let lf = null
const getLf = () => lf

const {
    canUndo, canRedo, hasSelected, hasEdgeSelected, isFitView,
    addTableNode, zoomIn, zoomOut, resetZoom, restoreZoom, undo, redo,
    saveGraph, exportJson, exportImage, reverseEdge, deleteSelected,
    onHistoryChange, onSelectionChange
} = useToolbar(getLf, emits)

const init = async () => {
    lf = new LogicFlow({
        container: document.getElementById(props.id),
        plugins: [InsertNodeInPolyline, Snapshot, SelectionSelect],
        ...logicFlowConfig
    })

    lf.register({ type: 'T-node', view: NodeView, model: NodeModel })
    lf.register({ type: 'edge', view: EdgeView, model: EdgeModel })
    lf.setDefaultEdgeType('edge')
    lf.graphModel.transformModel.setZoomMaxSize(1)
    lf.render(props.data)

    registerEvents(lf, { onHistoryChange, onSelectionChange })
}

const getGraphData = () => lf.getGraphData()
const setGraphData = (data) => lf.render(data)
const getInstance = () => lf

onMounted(init)

onBeforeUnmount(() => {
    if (lf) lf.destroy()
})

defineExpose({ getGraphData, setGraphData, getInstance, addTableNode })
</script>