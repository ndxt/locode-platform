<template>
  <div class="panel">
    <div class="left">
      <ModulePanel
        ref="ModulePanelRef"
        :getLf="getLf"
        :applicationId="applicationId"
        @moduleChange="onModuleChange"
        @tableDblClick="onPanelTableDblClick"
        @tableClick="onPanelTableClick"
        @addTables="onBatchAddTables"
        @resourceChange="onModuleResourceChange"
      />
    </div>
    <div class="right">
      <ToolbarPanel
        :openHistory="openHistory"
        :applicationId="applicationId"
        :currentModuleId="currentModuleId"
        :serviceId="serviceId"
      />
      <div class="logic_flow_canvas" @dragover.prevent>
        <LogicFlowCanvas ref="CanvasRef" :data="graphData" @vue:mounted="onCanvasMounted" />
      </div>
    </div>
    <template v-show="false">
      <SetTable
        ref="EditTableRef"
        :row="editingNode"
        :applicationId="applicationId"
        :serviceId="serviceId"
        @ok="updateTableNode"
      />
      <SetRelation
        ref="EditRelationRef"
        :edge="editingEdge"
        @ok="updateEdgeRelation"
        @cancel="cancelEdgeRelation"
      />
    </template>
    <VersionPanel
      ref="VersionPanelRef"
      :projectName="'当前项目'"
      :getGraphData="getSnapshot"
      :getDbKey="getDbKey"
      @rollback="rollbackVersion"
    />
  </div>
</template>

<script setup>
import { ref, toRaw, onMounted, onBeforeUnmount, computed } from 'vue';
import { useRoute } from 'vue-router';
import { useStore } from 'vuex';
import { moduleApi } from '@/api';
import { LogicFlow as LogicFlowCanvas } from '@/components';
import { toLFGraphData, fromLFGraphData } from '@/utils';
import { initToolbar, resetToolbar, setPending, addTableNodes } from './toolbar.js';
import { initEvents, registerEvents, resetEvents } from './event.js';
import SetTable from './operation/setTable.vue';
import SetRelation from './operation/setRelation.vue';
import ModulePanel from './operation/modulePanel.vue';
import ToolbarPanel from './operation/toolbarPanel.vue';
import VersionPanel from './operation/versionPanel.vue';

const route = useRoute();
const store = useStore();
const { logicFlow: _dbKeyBase } = store.state.config.DB.keys;
const applicationId = computed(
  () => route.params.applicationId || store.state.appInfo?.applicationId || '',
);

const ModulePanelRef = ref(null);
const currentModuleId = ref('');
const serviceId = ref('');
const getDbKey = (moduleId) => `${_dbKeyBase}_${moduleId || currentModuleId.value}`;

const graphData = ref({ nodes: [], edges: [] });
let pageReady = false;
let loadToken = 0;
let saveTimer = null;
let pendingSaveData = null;
let pendingSaveModuleId = '';
let unregisterEvents = null;

const CanvasRef = ref(null);
const getLf = () => CanvasRef.value?.getInstance();

onMounted(async () => {
  pageReady = true;
});

const normalizeDesign = (data) => {
  if (!data) return null;
  if (typeof data === 'string') {
    try {
      return JSON.parse(data);
    } catch (e) {
      return null;
    }
  }
  return data;
};

const loadModuleData = async (moduleId) => {
  const currentLoadToken = ++loadToken;
  if (!moduleId) {
    graphData.value = { nodes: [], edges: [] };
    const lf = getLf();
    if (lf) {
      lf.render({ nodes: [], edges: [] });
      lf.fitView(100);
    }
    return;
  }
  const { code, data } = await moduleApi.getDesign(moduleId);
  if (currentLoadToken !== loadToken) return;
  const lf = getLf();
  const lfData =
    code === 0 && normalizeDesign(data)
      ? toLFGraphData(normalizeDesign(data))
      : { nodes: [], edges: [] };
  graphData.value = lfData;
  if (lf) {
    lf.render(lfData);
    lf.fitView(100);
  }
};

const saveToServer = async (data, moduleId = currentModuleId.value) => {
  if (!moduleId) return;
  const payload = JSON.parse(JSON.stringify(fromLFGraphData(toRaw(data))));
  await moduleApi.setDesign({ moduleId, ...payload });
};

const flushPendingSave = async () => {
  if (!pendingSaveData || !pendingSaveModuleId) return;
  const data = pendingSaveData;
  const moduleId = pendingSaveModuleId;
  pendingSaveData = null;
  pendingSaveModuleId = '';
  if (saveTimer) {
    clearTimeout(saveTimer);
    saveTimer = null;
  }
  await saveToServer(data, moduleId);
};

const scheduleSave = (data, moduleId) => {
  pendingSaveData = data;
  pendingSaveModuleId = moduleId;
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    flushPendingSave();
  }, 500);
};

const handleSave = async (data) => {
  await flushPendingSave();
  await saveToServer(data);
};

const handleChange = (data) => {
  if (!pageReady || !currentModuleId.value) return;
  scheduleSave(data, currentModuleId.value);
};

const emit = (event, data) => {
  if (event === 'save') handleSave(data);
  if (event === 'change') handleChange(data);
};
initToolbar(getLf, emit);

const onModuleChange = async (moduleId) => {
  const lf = getLf();
  const previousModuleId = currentModuleId.value;
  if (lf && pageReady && previousModuleId) {
    await flushPendingSave();
    await saveToServer(lf.getGraphData(), previousModuleId);
  }
  currentModuleId.value = moduleId;
  await loadModuleData(moduleId);
};

const onPanelTableDblClick = (tableData) => {
  editingNodeId = null;
  editingNode.value = tableData;
  EditTableRef.value?.open();
};

const onPanelTableClick = (tableData) => {
  const lf = getLf();
  if (!lf) return;
  const { nodes } = lf.getGraphData();
  const target = nodes.find((n) => n.properties?.tableName === tableData.tableName);
  if (target) {
    lf.selectElementById(target.id);
    lf.focusOn({ id: target.id });
  }
};

const onBatchAddTables = (tables) => {
  addTableNodes(tables);
};

const onModuleResourceChange = (value) => {
  serviceId.value = value || '';
};

const EditTableRef = ref(null);
const editingNode = ref(null);
let editingNodeId = null;

const EditRelationRef = ref(null);
const editingEdge = ref(null);
let editingEdgeId = null;
let pendingEdge = null;
let isConfirming = false;

const onNodeDblClick = (data) => {
  editingNodeId = data.id;
  editingNode.value = data.properties;
  EditTableRef.value?.open();
};

const onEdgeDblClick = (data) => {
  const lf = getLf();
  if (!lf) return;
  editingEdgeId = data.id;
  const edgeModel = lf.getEdgeModelById(data.id);
  const sourceNode = lf.getNodeModelById(data.sourceNodeId);
  const targetNode = lf.getNodeModelById(data.targetNodeId);
  editingEdge.value = {
    ...data,
    properties: edgeModel?.properties || data.properties,
    sourceNode: sourceNode?.getData(),
    targetNode: targetNode?.getData(),
  };
  EditRelationRef.value?.open();
};

const onEdgeAdd = (data) => {
  if (isConfirming) return;
  const lf = getLf();
  if (!lf) return;
  const sourceNode = lf.getNodeModelById(data.sourceNodeId);
  const targetNode = lf.getNodeModelById(data.targetNodeId);
  pendingEdge = {
    type: data.type,
    sourceNodeId: data.sourceNodeId,
    targetNodeId: data.targetNodeId,
  };
  setPending(true);
  lf.deleteEdge(data.id);
  setPending(false);
  editingEdgeId = null;
  editingEdge.value = {
    properties: {},
    sourceNode: sourceNode?.getData(),
    targetNode: targetNode?.getData(),
  };
  EditRelationRef.value?.open();
};

const onNodeClick = (data) => {
  ModulePanelRef.value?.selectTable(data.properties.tableName);
};

initEvents(emit, onNodeDblClick, onEdgeDblClick, onEdgeAdd, onNodeClick);

const onCanvasMounted = () => {
  const lf = getLf();
  if (!lf) return;
  unregisterEvents?.();
  unregisterEvents = registerEvents(lf);
};

const updateTableNode = (tableData) => {
  if (!editingNodeId) return;
  const lf = getLf();
  if (!lf) return;
  const node = lf.getNodeModelById(editingNodeId);
  if (node) {
    const { tableName, tableLabelName, tableTag, metadataJson, publishStatus } = tableData;
    node.setProperties({ tableName, tableLabelName, tableTag, metadataJson, publishStatus });
  }
};

const updateEdgeRelation = (data) => {
  const lf = getLf();
  if (!lf) return;
  if (pendingEdge) {
    isConfirming = true;
    const newEdge = lf.addEdge({ ...pendingEdge, properties: data });
    isConfirming = false;
    lf.selectElementById(newEdge.id);
    pendingEdge = null;
  } else if (editingEdgeId) {
    const edge = lf.getEdgeModelById(editingEdgeId);
    if (edge) {
      edge.setProperties({ ...edge.properties, ...data });
    }
  }
};

const cancelEdgeRelation = () => {
  pendingEdge = null;
};

const VersionPanelRef = ref(null);
const openHistory = () => VersionPanelRef.value?.open();
const getSnapshot = () => {
  const lfData = getLf()?.getGraphData();
  return lfData ? fromLFGraphData(lfData) : null;
};

const rollbackVersion = (backendData) => {
  const lf = getLf();
  if (!lf || !backendData) return;
  const lfData = toLFGraphData(backendData);
  lf.render(lfData);
  saveToServer(lfData);
};

onBeforeUnmount(() => {
  unregisterEvents?.();
  unregisterEvents = null;
  flushPendingSave();
  if (saveTimer) {
    clearTimeout(saveTimer);
    saveTimer = null;
  }
  resetEvents();
  resetToolbar();
});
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
