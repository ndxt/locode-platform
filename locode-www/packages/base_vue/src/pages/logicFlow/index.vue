<template>
  <div class="panel">
    <div class="left">
      <ModulePanel ref="ModulePanelRef" :getLf="getLf" @moduleChange="onModuleChange" @tableDblClick="onPanelTableDblClick"
        @tableClick="onPanelTableClick" @addTables="onBatchAddTables" />
    </div>
    <div class="right">
      <ToolPanel :openHistory="openHistory" />
      <div class="logic_flow_canvas" @dragover.prevent>
        <LogicFlowCanvas ref="CanvasRef" :data="graphData" @vue:mounted="onCanvasMounted" />
      </div>
    </div>
    <template v-show="false">
      <SetTable ref="EditTableRef" :row="editingNode" @ok="updateTableNode" />
      <SetRelation ref="EditRelationRef" :edge="editingEdge" @ok="updateEdgeRelation" @cancel="cancelEdgeRelation" />
    </template>
    <VersionPanel ref="VersionPanelRef" :projectName="'当前项目'" :getGraphData="getSnapshot" :getDbKey="getDbKey"
      @rollback="rollbackVersion" />
  </div>
</template>

<script setup>
import { ref, toRaw, onMounted, onBeforeUnmount } from 'vue'
import { useStore } from 'vuex'
import { LogicFlow as LogicFlowCanvas } from '@/components'
import { getDB, setDB, toLFGraphData, fromLFGraphData } from '@/utils'
import { initToolbar, resetToolbar, setPending, addTableNodes } from './tool.js'
import { initEvents, registerEvents, resetEvents } from './event.js'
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
let loadToken = 0
let saveTimer = null
let pendingSaveData = null
let pendingSaveDbKey = ''
let unregisterEvents = null

onMounted(async () => {
  await loadModuleData(currentModuleId)
  dbReady = true
})

const loadModuleData = async (moduleId) => {
  const currentToken = ++loadToken
  const cache = await getDB(getDbKey(moduleId))
  if (currentToken !== loadToken) return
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

const saveToDB = async (data, dbKey = getDbKey()) => {
  const cache = await getDB(dbKey) || {}
  cache.current = JSON.parse(JSON.stringify(fromLFGraphData(toRaw(data))))
  await setDB(dbKey, cache)
}

const flushPendingSave = async () => {
  if (!pendingSaveData || !pendingSaveDbKey) return
  const data = pendingSaveData
  const dbKey = pendingSaveDbKey
  pendingSaveData = null
  pendingSaveDbKey = ''
  if (saveTimer) {
    clearTimeout(saveTimer)
    saveTimer = null
  }
  await saveToDB(data, dbKey)
}

const scheduleSave = (data, dbKey) => {
  pendingSaveData = data
  pendingSaveDbKey = dbKey
  if (saveTimer) clearTimeout(saveTimer)
  saveTimer = setTimeout(() => {
    flushPendingSave()
  }, 500)
}

const handleSave = async (data) => {
  await flushPendingSave()
  await saveToDB(data)
}
const handleChange = (data) => {
  if (!dbReady) return
  scheduleSave(data, getDbKey())
}
const emit = (event, data) => {
  if (event === 'save') handleSave(data)
  if (event === 'change') handleChange(data)
}
initToolbar(getLf, emit)

// ---- 模块切换 ----
const onModuleChange = async (moduleId) => {
  const lf = getLf()
  if (lf && dbReady) {
    await flushPendingSave()
    await saveToDB(lf.getGraphData())
  }
  currentModuleId = moduleId
  ModulePanelRef.value?.setActiveModule(moduleId)
  await loadModuleData(moduleId)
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
  const { nodes } = lf.getGraphData()
  const target = nodes.find(n => n.properties?.tableName === tableData.tableName)
  if (target) {
    lf.selectElementById(target.id)
    lf.focusOn({ id: target.id })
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
  if (!lf) return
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
  if (!lf) return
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
  if (!lf) return
  unregisterEvents?.()
  unregisterEvents = registerEvents(lf)
}

const updateTableNode = (tableData) => {
  if (!editingNodeId) return
  const lf = getLf()
  if (!lf) return
  const node = lf.getNodeModelById(editingNodeId)
  if (node) {
    const { tableName, tableLabelName, tableTag, metadataJson } = tableData
    node.setProperties({ tableName, tableLabelName, tableTag, metadataJson })
  }
}

const updateEdgeRelation = (data) => {
  const lf = getLf()
  if (!lf) return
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

onBeforeUnmount(() => {
  unregisterEvents?.()
  unregisterEvents = null
  flushPendingSave()
  if (saveTimer) {
    clearTimeout(saveTimer)
    saveTimer = null
  }
  resetEvents()
  resetToolbar()
})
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
