import { ref } from 'vue';
import { message } from 'ant-design-vue';
import store from '@/store';
import { tableApi } from '@/api';
import { getSnapshotCssRules } from '@/components/logic_flow/config.js';

const runtime = {
  getLf: null,
  emits: null,
};
let nodeCounter = 0;
export let isReversing = false;
export let isPending = false;
export let isDeletingNode = false;
export const setPending = (v) => {
  isPending = v;
};

export const canUndo = ref(false);
export const canRedo = ref(false);
export const hasSelected = ref(false);
export const hasEdgeSelected = ref(false);
export const isFitView = ref(false);

export const initToolbar = (_getLf, _emits) => {
  runtime.getLf = _getLf;
  runtime.emits = _emits;
};

export const resetToolbar = () => {
  runtime.getLf = null;
  runtime.emits = null;
  isReversing = false;
  isPending = false;
  isDeletingNode = false;
  canUndo.value = false;
  canRedo.value = false;
  hasSelected.value = false;
  hasEdgeSelected.value = false;
  isFitView.value = false;
};

const getLf = () => runtime.getLf?.();

const withLf = (action) => {
  const lf = getLf();
  if (!lf) return null;
  return action(lf);
};

export const addTableNode = (tableData) => {
  withLf((lf) => {
    nodeCounter++;
    const { tableId, tableName, tableLabelName, tableTag, metadataJson, publishStatus } =
      tableData || {};
    lf.addNode({
      id: tableName,
      type: 'T-node',
      x: 300 + nodeCounter * 50,
      y: 200 + nodeCounter * 50,
      properties: {
        tableId,
        tableName,
        tableLabelName,
        tableTag: tableTag || 'circle_1',
        metadataJson,
        publishStatus,
      },
    });
  });
};

export const addTableNodes = (tableList) => {
  withLf((lf) => {
    const cols = 3;
    const gapX = 400,
      gapY = 300;
    const startX = 300,
      startY = 200;
    tableList.forEach((tableData, i) => {
      nodeCounter++;
      const col = i % cols,
        row = Math.floor(i / cols);
      const { tableId, tableName, tableLabelName, tableTag, metadataJson, publishStatus } =
        tableData || {};
      lf.addNode({
        id: tableName,
        type: 'T-node',
        x: startX + col * gapX,
        y: startY + row * gapY,
        properties: {
          tableId,
          tableName,
          tableLabelName,
          tableTag: tableTag || 'circle_1',
          metadataJson,
          publishStatus,
        },
      });
    });
  });
};

export const zoomIn = () => withLf((lf) => lf.zoom(true));
export const zoomOut = () => withLf((lf) => lf.zoom(false));

export const resetZoom = () => {
  withLf((lf) => {
    lf.resetZoom();
    lf.fitView(100);
    isFitView.value = true;
  });
};

export const restoreZoom = () => {
  withLf((lf) => {
    lf.resetZoom();
    lf.resetTranslate();
    isFitView.value = false;
  });
};

export const undo = () => withLf((lf) => lf.undo());
export const redo = () => withLf((lf) => lf.redo());

export const saveGraph = () => {
  const data = withLf((lf) => lf.getGraphData());
  if (!data || !runtime.emits) return;
  runtime.emits('save', data);
  message.success('保存成功');
};

export const exportJson = () => {
  const data = withLf((lf) => lf.getGraphData());
  if (!data) return;
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `logic-flow-${Date.now()}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  message.success('导出JSON成功');
};

export const exportImage = () => {
  withLf((lf) => {
    // 根据当前主题注入对应的 CSS
    lf.extension.snapshot.customCssRules = getSnapshotCssRules(store.getters.useDark);
    lf.getSnapshot();
    message.success('图片已下载');
  });
};

export const reverseEdge = () => {
  withLf((lf) => {
    const { edges } = lf.getSelectElements();
    if (!edges.length) {
      message.warning('请先选中要反转的连线');
      return;
    }
    isReversing = true;
    edges.forEach((edge) => {
      const { id, type, sourceNodeId, targetNodeId, properties, text } = edge;
      lf.deleteEdge(id);
      const newEdge = lf.addEdge({
        type,
        sourceNodeId: targetNodeId,
        targetNodeId: sourceNodeId,
        properties,
        text,
      });
      lf.selectElementById(newEdge.id);
    });
    isReversing = false;
  });
};

export const deleteSelected = () => {
  withLf((lf) => {
    const { nodes, edges } = lf.getSelectElements();
    if (!nodes.length && !edges.length) {
      message.warning('请先选中要删除的节点或连线');
      return;
    }
    edges.forEach((edge) => lf.deleteEdge(edge.id));
    isDeletingNode = true;
    nodes.forEach((node) => lf.deleteNode(node.id));
    isDeletingNode = false;
  });
};

export const publishModule = (moduleId) => {
  if (!moduleId) {
    message.warning('请先选择模块');
    return;
  }
  withLf(async (lf) => {
    saveGraph();
    const { code } = await tableApi.publishModule({ moduleId });
    if (code === 0) {
      message.success('模块表结构发布成功');
    }
  });
};
