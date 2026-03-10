<template>
    <div class="logic_flow_wrapper">
        <div class="logic_flow_tool">
            <a-space>
                <SetTable fromLF @ok="addTableNode" />
                <a-tooltip title="反转引用">
                    <SwapOutlined @click="reverseEdge" :class="{ disabled: !hasEdgeSelected }" />
                </a-tooltip>
                <a-divider type="vertical" />
                <a-tooltip title="放大">
                    <ZoomInOutlined @click="zoomIn" />
                </a-tooltip>
                <a-tooltip title="缩小">
                    <ZoomOutOutlined @click="zoomOut" />
                </a-tooltip>
                <a-tooltip :title="isFitView ? '恢复缩放' : '适应画布'">
                    <CompressOutlined v-if="isFitView" @click="restoreZoom" />
                    <ExpandOutlined v-else @click="resetZoom" />
                </a-tooltip>
                <a-divider type="vertical" />
                <a-tooltip title="撤销">
                    <UndoOutlined @click="undo" :class="{ disabled: !canUndo }" />
                </a-tooltip>
                <a-tooltip title="重做">
                    <RedoOutlined @click="redo" :class="{ disabled: !canRedo }" />
                </a-tooltip>
                <a-divider type="vertical" />
                <a-tooltip title="保存">
                    <SaveOutlined @click="saveGraph" />
                </a-tooltip>
                <a-tooltip title="历史版本">
                    <HistoryOutlined @click="openHistory" />
                </a-tooltip>
                <a-tooltip title="导出JSON">
                    <ExportOutlined @click="exportJson" />
                </a-tooltip>
                <a-tooltip title="导出图片">
                    <PictureOutlined @click="exportImage" />
                </a-tooltip>
                <a-divider type="vertical" />
                <a-tooltip title="删除选中">
                    <DeleteOutlined @click="deleteSelected" :class="{ disabled: !hasSelected }"
                        style="color: #ff4d4f" />
                </a-tooltip>
                <a-divider type="vertical" />
                <a-tooltip :title="useDark ? '浅色模式' : '深色模式'">
                    <img :src="getImgUrl(`icon_${useDark ? 'sun' : 'moon'}.png`)" width="20" height="20"
                        :style="{ filter: useDark ? 'invert(1)' : 'none' }" style="cursor: pointer"
                        @click="toggleTheme" />
                </a-tooltip>
            </a-space>
        </div>
        <LogicFlowCanvas ref="CanvasRef" :data="graphData" @vue:mounted="onCanvasMounted" />
        <div v-show="false">
            <SetTable ref="EditTableRef" fromLF :row="editingNode" @ok="updateTableNode" />
            <SetRelation ref="EditRelationRef" :edge="editingEdge" @ok="updateEdgeRelation"
                @cancel="cancelEdgeRelation" />
        </div>
        <HistoryVersion ref="HistoryVersionRef" :projectName="'当前项目'" :getGraphData="getSnapshot"
            @rollback="rollbackVersion" />
    </div>
</template>

<script setup>
import { ref, computed, toRaw, onMounted } from 'vue'
import { useStore } from 'vuex'
import { LogicFlow as LogicFlowCanvas } from '@/components'
import { getImgUrl, getDB, setDB, toLFGraphData, fromLFGraphData } from '@/utils'
import { defaultGraphData, largeGraphData } from './demoData.js'
import {
    canUndo, canRedo, hasSelected, hasEdgeSelected, isFitView, initToolbar, setPending,
    addTableNode, zoomIn, zoomOut, resetZoom, restoreZoom, undo, redo,
    saveGraph, exportJson, exportImage, reverseEdge, deleteSelected
} from './tool.js'
import { initEvents, registerEvents } from './event.js'
import SetTable from '@/pages/database/operation/setTable.vue'
import SetRelation from './operation/setRelation.vue'
import HistoryVersion from './operation/historyVersion.vue'

const store = useStore()
const { logicFlow: _dbKey } = store.state.config.DB.keys
const useDark = computed(() => store.getters.useDark)
const toggleTheme = () => store.dispatch('setTheme', !useDark.value)

const graphData = ref(largeGraphData)
let dbReady = false

onMounted(async () => {
    const cache = await getDB(_dbKey)
    if (cache?.current) {
        const lfData = toLFGraphData(cache.current)
        graphData.value = lfData
        const lf = getLf()
        if (lf) lf.render(lfData)
    }
    const lf = getLf()
    if (lf) lf.fitView(100)
    dbReady = true
})

const CanvasRef = ref(null)
const getLf = () => CanvasRef.value?.getInstance()

const saveToDB = async (data) => {
    const cache = await getDB(_dbKey) || {}
    cache.current = JSON.parse(JSON.stringify(fromLFGraphData(toRaw(data))))
    await setDB(_dbKey, cache)
}
const handleSave = (data) => {
    saveToDB(data)
}
const handleChange = (data) => {
    if (dbReady) saveToDB(data)
}
const emit = (event, data) => {
    if (event === 'save') handleSave(data)
    if (event === 'change') handleChange(data)
}
initToolbar(getLf, emit)

const EditTableRef = ref(null)
const editingNode = ref(null)
let editingNodeId = null

const EditRelationRef = ref(null)
const editingEdge = ref(null)
let editingEdgeId = null
let pendingEdge = null
let isConfirming = false

const onNodeDblClick = (data) => {
    editingNodeId = data.id
    editingNode.value = data.properties
    EditTableRef.value?.open()
}

const onEdgeDblClick = (data) => {
    const lf = getLf()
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
    const lf = getLf()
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

initEvents(emit, onNodeDblClick, onEdgeDblClick, onEdgeAdd)

const onCanvasMounted = () => {
    const lf = getLf()
    if (lf) registerEvents(lf)
}

const updateTableNode = (tableData) => {
    if (!editingNodeId) return
    const lf = getLf()
    const node = lf.getNodeModelById(editingNodeId)
    if (node) {
        const { tableName, tableLabelName, tableTag, metadataJson } = tableData
        node.setProperties({ tableName, tableLabelName, tableTag, metadataJson })
    }
}

const updateEdgeRelation = (data) => {
    const lf = getLf()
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

const HistoryVersionRef = ref(null)
const openHistory = () => HistoryVersionRef.value?.open()
const getSnapshot = () => {
    const lfData = getLf()?.getGraphData()
    return lfData ? fromLFGraphData(lfData) : null
}
const rollbackVersion = (backendData) => {
    const lf = getLf()
    if (!lf || !backendData) return
    const lfData = toLFGraphData(backendData)
    lf.render(lfData)
    saveToDB(lfData)
}
</script>

<style scoped lang="less">
.logic_flow_wrapper {
    width: 100%;
    height: 100%;
    display: flex;
    flex-direction: column;
    position: relative;
}

.logic_flow_tool {
    position: absolute;
    top: 0;
    left: 0%;
    display: flex;
    align-items: center;
    padding: 10px;
    z-index: 10;
    width: 100%;
    justify-content: center;

    :deep(.ant-space) {
        flex-wrap: wrap;
    }

    :deep(.ant-btn) {
        &:disabled {
            opacity: 0.5;
            cursor: not-allowed;
        }
    }

    .anticon {
        font-size: 18px;
        cursor: pointer;
        padding: 4px;
        border-radius: 4px;

        &:hover {
            color: #1677ff;
        }

        &.disabled {
            opacity: 0.3;
            pointer-events: none;
        }
    }

    .partition {
        height: 20px;
        border: 1px solid #bebebe;
        margin: 0 20px;
    }
}
</style>
