<template>
    <div class="panel">
        <div class="left">
            <ModulePanel ref="ModulePanelRef" :getLf="getLf" @moduleChange="onModuleChange" @tableDblClick="onPanelTableDblClick"
                @tableClick="onPanelTableClick" @addTables="onBatchAddTables" />
        </div>
        <div class="right">
            <ToolPanel :openHistory="openHistory" />
            <div class="logic_flow_canvas" @dragover.prevent @drop="onCanvasDrop">
                <LogicFlowCanvas ref="CanvasRef" :data="graphData" @vue:mounted="onCanvasMounted" />
            </div>
        </div>
        <template v-show="false">
            <SetTable ref="EditTableRef" :row="editingNode" @ok="updateTableNode" />
            <SetRelation ref="EditRelationRef" :edge="editingEdge" @ok="updateEdgeRelation"
                @cancel="cancelEdgeRelation" />
        </template>
        <VersionPanel ref="VersionPanelRef" :projectName="'当前项目'" :getGraphData="getSnapshot"
            @rollback="rollbackVersion" />
    </div>
</template>

<script setup>
import { ref, toRaw, onMounted } from 'vue'
import { useStore } from 'vuex'
import { LogicFlow as LogicFlowCanvas } from '@/components'
import { getDB, setDB, toLFGraphData, fromLFGraphData } from '@/utils'
import { initToolbar, setPending, addTableNodeAt, addTableNodes } from './tool.js'
import { initEvents, registerEvents } from './event.js'
import SetTable from './operation/setTable.vue'
import SetRelation from './operation/setRelation.vue'
import ModulePanel from './operation/modulePanel.vue'
import ToolPanel from './operation/toolPanel.vue'
import VersionPanel from './operation/versionPanel.vue'

const store = useStore()
const { logicFlow: _dbKeyBase } = store.state.config.DB.keys

const ModulePanelRef = ref(null)
let currentModuleId = 'mod_hr'
const getDbKey = (moduleId) => `${_dbKeyBase}_${moduleId || currentModuleId}`

const graphData = ref({ nodes: [], edges: [] })
let dbReady = false

onMounted(async () => {
    await loadModuleData(currentModuleId)
    dbReady = true
})

const loadModuleData = async (moduleId) => {
    const cache = await getDB(getDbKey(moduleId))
    const lf = getLf()
    if (cache?.current) {
        const lfData = toLFGraphData(cache.current)
        graphData.value = lfData
        if (lf) lf.render(lfData)
    } else {
        graphData.value = { nodes: [], edges: [] }
        if (lf) lf.render({ nodes: [], edges: [] })
    }
    if (lf) lf.fitView(100)
}

const CanvasRef = ref(null)
const getLf = () => CanvasRef.value?.getInstance()

const saveToDB = async (data) => {
    const cache = await getDB(getDbKey()) || {}
    cache.current = JSON.parse(JSON.stringify(fromLFGraphData(toRaw(data))))
    await setDB(getDbKey(), cache)
}
const handleSave = (data) => { saveToDB(data) }
const handleChange = (data) => { if (dbReady) saveToDB(data) }
const emit = (event, data) => {
    if (event === 'save') handleSave(data)
    if (event === 'change') handleChange(data)
}
initToolbar(getLf, emit)

// ---- 模块切换 ----
const onModuleChange = async (moduleId) => {
    const lf = getLf()
    if (lf && dbReady) {
        await saveToDB(lf.getGraphData())
    }
    currentModuleId = moduleId
    ModulePanelRef.value?.setActiveModule(moduleId)
    await loadModuleData(moduleId)
}

// ---- 拖拽添加 ----
const onCanvasDrop = (e) => {
    const raw = e.dataTransfer.getData('application/json')
    if (!raw) return
    try {
        const tableData = JSON.parse(raw)
        const lf = getLf()
        if (!lf) return
        const { x, y } = lf.getPointByClient(e.clientX, e.clientY)
        addTableNodeAt(tableData, x, y)
    } catch { /* ignore */ }
}

// ---- 面板事件 ----
const onPanelTableDblClick = (tableData) => {
    editingNodeId = null
    editingNode.value = tableData
    EditTableRef.value?.open()
}
const onPanelTableClick = (tableData) => {
    const lf = getLf()
    if (!lf) return
    const node = lf.getNodeModelById(tableData.tableName)
    if (node) {
        lf.selectElementById(node.id)
        lf.focusOn({ id: node.id })
        // const bounds = node.getBounds()
        // lf.translateCenter(bounds.centerX, bounds.centerY)
    }
}
const onBatchAddTables = (tables) => { addTableNodes(tables) }

// ---- 节点/边编辑 ----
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

const onNodeClick = (data) => {
    ModulePanelRef.value?.selectTable(data.properties.tableName)
}

initEvents(emit, onNodeDblClick, onEdgeDblClick, onEdgeAdd, onNodeClick)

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

const cancelEdgeRelation = () => { pendingEdge = null }

const VersionPanelRef = ref(null)
const openHistory = () => VersionPanelRef.value?.open()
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
.panel {
    display: flex;
    flex: auto;
    overflow: hidden;

    .left {
        display: flex;
    }

    .right {
        flex: auto;
        display: flex;
        flex-direction: column;
        overflow: hidden;
        position: relative;

        .logic_flow_canvas {
            flex: auto;
            overflow: hidden;
        }
    }
}
</style>
