<template>
  <div class="module_panel" :class="{ collapsed }">
    <div v-if="!collapsed" class="panel_content">
      <a-tabs v-model:activeKey="activeTab" size="small">
        <a-tab-pane key="modules" tab="项目模块" />
        <a-tab-pane key="tables" tab="项目表" />
      </a-tabs>
      <!-- 项目模块 Tab -->
      <div v-show="activeTab === 'modules'" class="tab_body">
        <a-menu v-model:selectedKeys="selectedModuleKeys" mode="inline" @click="onModuleClick">
          <a-menu-item v-for="m in moduleList" :key="m.moduleId">
            <div class="module_item">
              <span class="module_name">{{ m.moduleName }}</span>
              <EditOutlined class="module_edit" @click.stop="editModule(m)" />
            </div>
          </a-menu-item>
        </a-menu>
        <div class="module_add">
          <SetModule @ok="addModule" />
        </div>
        <div v-show="false">
          <SetModule ref="EditModuleRef" :row="editingModule" @ok="addModule" />
        </div>
      </div>
      <!-- 项目表 Tab -->
      <div v-show="activeTab === 'tables'" class="tab_body">
        <div class="table_toolbar">
          <a-checkbox :checked="isAllChecked" :indeterminate="isIndeterminate" @change="toggleAll">全选</a-checkbox>
          <a-button size="small" type="primary" ghost :disabled="!checkedTables.length" @click="batchAdd">
            批量添加 {{ checkedTables.length ? `(${checkedTables.length})` : '' }}
          </a-button>
        </div>
        <div class="table_list">
          <div v-for="t in tableList" :key="t.tableName" class="table_row"
            draggable="true" @dragstart="onDragStart($event, t)" @dblclick="onTableDblClick(t)">
            <a-checkbox :checked="checkedTables.includes(t.tableName)"
              @change="e => toggleTable(t.tableName, e.target.checked)" />
            <div class="table_info">
              <div class="table_label">{{ t.tableLabelName }}</div>
              <div class="table_code">{{ t.tableName }}</div>
            </div>
          </div>
        </div>
      </div>
    </div>
    <div class="collapse_btn" @click="collapsed = !collapsed">
      <MenuUnfoldOutlined v-if="collapsed" />
      <MenuFoldOutlined v-else />
    </div>
  </div>
</template>

<script setup>
import { ref, computed } from 'vue'
import SetModule from './setModule.vue'
import { mockModules, mockTables } from '../mockData.js'

const emits = defineEmits(['moduleChange', 'tableDblClick', 'addTables', 'dragTable'])

const collapsed = ref(false)
const activeTab = ref('modules')

// ---- 项目模块 ----
const moduleList = ref([...mockModules])
const selectedModuleKeys = ref([mockModules[0]?.moduleId])
const currentModuleId = computed(() => selectedModuleKeys.value[0] || '')

const onModuleClick = ({ key }) => {
  if (key === currentModuleId.value) return
  emits('moduleChange', key)
}

const EditModuleRef = ref(null)
const editingModule = ref(null)

const editModule = (m) => {
  editingModule.value = m
  EditModuleRef.value?.open()
}

const addModule = (data) => {
  if (editingModule.value) {
    Object.assign(editingModule.value, data)
    editingModule.value = null
  } else {
    const moduleId = `mod_${Date.now()}`
    const newModule = { moduleId, ...data }
    moduleList.value.push(newModule)
    selectedModuleKeys.value = [moduleId]
    emits('moduleChange', moduleId)
  }
}

const setActiveModule = (moduleId) => {
  selectedModuleKeys.value = [moduleId]
}

// ---- 项目表 ----
const tableList = ref([...mockTables])
const checkedTables = ref([])

const isAllChecked = computed(() =>
  tableList.value.length > 0 && checkedTables.value.length === tableList.value.length
)
const isIndeterminate = computed(() =>
  checkedTables.value.length > 0 && checkedTables.value.length < tableList.value.length
)

const toggleAll = (e) => {
  checkedTables.value = e.target.checked ? tableList.value.map(t => t.tableName) : []
}
const toggleTable = (name, checked) => {
  if (checked) {
    checkedTables.value.push(name)
  } else {
    checkedTables.value = checkedTables.value.filter(n => n !== name)
  }
}

const batchAdd = () => {
  const tables = tableList.value.filter(t => checkedTables.value.includes(t.tableName))
  emits('addTables', tables)
  checkedTables.value = []
}

const onTableDblClick = (t) => {
  emits('tableDblClick', t)
}

const onDragStart = (e, t) => {
  e.dataTransfer.setData('application/json', JSON.stringify(t))
  e.dataTransfer.effectAllowed = 'copy'
}

defineExpose({ setActiveModule, currentModuleId })
</script>

<style scoped lang="less">
.module_panel {
  width: 280px;
  flex: none;
  display: flex;
  border-right: 1px solid #e8e8e8;
  position: relative;
  transition: width 0.2s;
  overflow: hidden;

  &.collapsed {
    width: 0;
    border-right: none;
  }

  .panel_content {
    width: 280px;
    display: flex;
    flex-direction: column;
    overflow: hidden;
    padding: 8px 8px 0;

    :deep(.ant-tabs-nav) {
      margin-bottom: 8px;
    }
  }

  .collapse_btn {
    position: absolute;
    right: -28px;
    top: 50%;
    transform: translateY(-50%);
    width: 28px;
    height: 48px;
    display: flex;
    align-items: center;
    justify-content: center;
    background: #fff;
    border: 1px solid #e8e8e8;
    border-left: none;
    border-radius: 0 6px 6px 0;
    cursor: pointer;
    z-index: 5;
    font-size: 14px;

    &:hover {
      color: #1677ff;
    }
  }
}

.tab_body {
  flex: auto;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

// 模块列表
:deep(.ant-menu) {
  border-inline-end: none !important;
  flex: auto;
  overflow: auto;
}

.module_item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;

  .module_name {
    flex: auto;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .module_edit {
    flex: none;
    opacity: 0;
    transition: opacity 0.2s;
    margin-left: 8px;

    &:hover {
      color: #1677ff;
    }
  }
}

:deep(.ant-menu-item:hover) .module_edit {
  opacity: 1;
}

.module_add {
  flex: none;
  padding: 8px 0;
  border-top: 1px solid #f0f0f0;
}

// 项目表
.table_toolbar {
  flex: none;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 4px 8px;
}

.table_list {
  flex: auto;
  overflow: auto;
}

.table_row {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 4px;
  border-radius: 4px;
  cursor: grab;
  user-select: none;

  &:hover {
    background: #f5f5f5;
  }

  .table_info {
    flex: auto;
    overflow: hidden;
    min-width: 0;
  }

  .table_label {
    font-size: 13px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .table_code {
    font-size: 11px;
    color: #999;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
}
</style>
