<template>
  <div class="toolbar_panel">
    <a-space>
      <SetTable :applicationId="applicationId" :serviceId="serviceId" @ok="addTableNode" />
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
        <DeleteOutlined
          @click="deleteSelected"
          :class="{ disabled: !hasSelected }"
          style="color: #ff4d4f"
        />
      </a-tooltip>
      <a-divider type="vertical" />
      <a-tooltip :title="useDark ? '浅色模式' : '深色模式'">
        <img
          :src="getImgUrl(`icon_${useDark ? 'sun' : 'moon'}.png`)"
          width="20"
          height="20"
          :style="{ filter: useDark ? 'invert(1)' : 'none' }"
          style="cursor: pointer"
          @click="toggleTheme"
        />
      </a-tooltip>
      <a-divider type="vertical" />
      <a-tooltip title="发布模块表结构">
        <RocketOutlined @click="publishModule(props.currentModuleId)" />
      </a-tooltip>
    </a-space>
  </div>
</template>

<script setup>
import { computed } from 'vue';
import { useStore } from 'vuex';
import { getImgUrl } from '@/utils';
import {
  canUndo,
  canRedo,
  hasSelected,
  hasEdgeSelected,
  isFitView,
  addTableNode,
  zoomIn,
  zoomOut,
  resetZoom,
  restoreZoom,
  undo,
  redo,
  saveGraph,
  exportJson,
  exportImage,
  reverseEdge,
  deleteSelected,
  publishModule,
} from '../toolbar.js';
import SetTable from '../operation/setTable.vue';

const props = defineProps({
  openHistory: Function,
  applicationId: { type: String, default: '' },
  currentModuleId: { type: String, default: '' },
  serviceId: { type: String, default: '' },
});

const store = useStore();
const useDark = computed(() => store.getters.useDark);
const toggleTheme = () => store.dispatch('setTheme', !useDark.value);
</script>

<style scoped lang="less">
.toolbar_panel {
  position: absolute;
  top: 0;
  left: 0;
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
}
</style>
