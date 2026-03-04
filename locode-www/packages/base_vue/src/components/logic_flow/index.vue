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
        <div v-show="false">
            <SetTable ref="EditTableRef" fromLF :row="editingNode" @ok="updateTableNode" />
            <SetRelation ref="EditRelationRef" :edge="editingEdge" @ok="updateEdgeRelation" @cancel="cancelEdgeRelation" />
        </div>
    </div>
</template>

<script setup>
import './style.less'
import { ref, computed, watch, onMounted, onBeforeUnmount } from 'vue'
import { useStore } from 'vuex'
import LogicFlow from '@logicflow/core'
import { InsertNodeInPolyline, Snapshot, SelectionSelect } from '@logicflow/extension'
import { NodeModel, NodeView } from './element/node.js'
import { EdgeModel, EdgeView } from './element/edge.js'
import { logicFlowConfig, themeConfig } from './config.js'
import { registerEvents, initEvents } from './event.js'
import {
    canUndo, canRedo, hasSelected, hasEdgeSelected, isFitView, initToolbar, setPending,
    addTableNode, zoomIn, zoomOut, resetZoom, restoreZoom, undo, redo,
    saveGraph, exportJson, exportImage, reverseEdge, deleteSelected
} from './operation/tool.js'
import SetTable from '@/pages/database/operation/setTable.vue'
import SetRelation from './operation/setRelation.vue'
import '@logicflow/core/dist/index.css'
import '@logicflow/extension/lib/index.css'

const store = useStore()
const useDark = computed(() => store.getters.useDark)

const props = defineProps({
    id: { type: String, default: 'logic_flow_id' },
    data: { type: Object, default: null }
})
const emits = defineEmits(['save', 'change'])

let lf = null
const getLf = () => lf
initToolbar(getLf, emits)

const EditTableRef = ref(null)
const editingNode = ref(null)
let editingNodeId = null

const EditRelationRef = ref(null)
const editingEdge = ref(null)
let editingEdgeId = null
let pendingEdge = null

const onNodeDblClick = (data) => {
    editingNodeId = data.id
    editingNode.value = data.properties
    EditTableRef.value?.open()
}

const onEdgeDblClick = (data) => {
    editingEdgeId = data.id
    const edgeModel = lf.getEdgeModelById(data.id)
    const sourceNode = lf.getNodeModelById(data.sourceNodeId)
    const targetNode = lf.getNodeModelById(data.targetNodeId)
    editingEdge.value = {
        ...data,
        properties: edgeModel?.properties || data.properties,
        sourceNode: sourceNode?.getData(),
        targetNode: targetNode?.getData(),
    }
    EditRelationRef.value?.open()
}

const onEdgeAdd = (data) => {
    if (isConfirming) return
    const sourceNode = lf.getNodeModelById(data.sourceNodeId)
    const targetNode = lf.getNodeModelById(data.targetNodeId)
    pendingEdge = {
        type: data.type,
        sourceNodeId: data.sourceNodeId,
        targetNodeId: data.targetNodeId,
    }
    setPending(true)
    lf.deleteEdge(data.id)
    setPending(false)
    editingEdgeId = null
    editingEdge.value = {
        properties: {},
        sourceNode: sourceNode?.getData(),
        targetNode: targetNode?.getData(),
    }
    EditRelationRef.value?.open()
}

initEvents(emits, onNodeDblClick, onEdgeDblClick, onEdgeAdd)

const updateTableNode = (tableData) => {
    if (!editingNodeId) return
    const node = lf.getNodeModelById(editingNodeId)
    if (node) {
        const { tableName, tableLabelName, tableTag, metadataJson } = tableData
        node.setProperties({ tableName, tableLabelName, tableTag, metadataJson })
    }
}

let isConfirming = false

const updateEdgeRelation = (data) => {
    if (pendingEdge) {
        isConfirming = true
        const newEdge = lf.addEdge({ ...pendingEdge, properties: data })
        isConfirming = false
        lf.selectElementById(newEdge.id)
        pendingEdge = null
    } else if (editingEdgeId) {
        const edge = lf.getEdgeModelById(editingEdgeId)
        if (edge) {
            edge.setProperties({ ...edge.properties, ...data })
        }
    }
}

const cancelEdgeRelation = () => {
    pendingEdge = null
}

const init = async () => {
    lf = new LogicFlow({
        container: document.getElementById(props.id),
        plugins: [InsertNodeInPolyline, Snapshot, SelectionSelect],
        ...logicFlowConfig
    })

    lf.register({ type: 'T-node', view: NodeView, model: NodeModel })
    lf.register({ type: 'edge', view: EdgeView, model: EdgeModel })
    lf.setDefaultEdgeType('edge')
    lf.render(props.data)
    if (props.data) lf.fitView(50)

    registerEvents(lf)
    applyTheme(useDark.value)
}

const applyTheme = (isDark) => {
    if (!lf) return
    const t = isDark ? themeConfig.dark : themeConfig.light
    const container = document.getElementById(props.id)
    const bg = container?.querySelector('.lf-background-area')
    if (bg) bg.style.background = t.background.backgroundColor
    lf.setTheme({
        baseEdge: { ...logicFlowConfig.style.baseEdge, ...t.style.baseEdge },
        edgeText: { ...logicFlowConfig.style.edgeText, ...t.style.edgeText },
    })
}

watch(useDark, applyTheme)

const getGraphData = () => lf.getGraphData()
const setGraphData = (data) => lf.render(data)
const getInstance = () => lf

onMounted(init)

onBeforeUnmount(() => {
    if (lf) lf.destroy()
})

defineExpose({ getGraphData, setGraphData, getInstance, addTableNode })
</script>
