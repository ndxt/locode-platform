<template>
  <div class="module_panel" :class="{ collapsed }">
    <div v-if="!collapsed" class="panel_content">
      <a-tabs v-model:activeKey="activeTab" size="small">
        <a-tab-pane key="modules" :tab="`项目模块（${moduleList.length}）`" />
        <a-tab-pane key="tables" :tab="`项目表（${tableList.length}）`" />
        <template #rightExtra>
          <SetModule v-if="activeTab === 'modules'" @ok="addModule" />
        </template>
      </a-tabs>
      <div v-show="activeTab === 'modules'" class="tab_body">
        <a-menu v-model:selectedKeys="selectedModuleKeys" mode="inline" @click="onModuleClick">
          <a-menu-item v-for="m in moduleList" :key="m.moduleId">
            <div class="module_item">
              <span class="module_name">{{ m.moduleName }}</span>
              <SetModule :row="m" @ok="(data) => editModule(m, data)" />
              <a-popconfirm :title="`删除（${m.moduleName}）？`" @confirm="removeModule(m)">
                <DeleteOutlined class="red" @click.stop />
              </a-popconfirm>
            </div>
          </a-menu-item>
        </a-menu>
      </div>
      <div v-show="activeTab === 'tables'" class="tab_body">
        <div class="table_toolbar">
          <div class="search_row">
            <a-input v-model:value="searchText" placeholder="搜索表名或标签" allow-clear />
          </div>
          <div class="action_row">
            <a-checkbox :checked="isAllChecked" :indeterminate="isIndeterminate" @change="toggleAll">全选</a-checkbox>
            <a-button size="small" type="primary" ghost :disabled="!checkedTables.size" @click="batchAdd">
              批量添加 {{ checkedTables.size ? `(${checkedTables.size})` : '' }}
            </a-button>
          </div>
        </div>
        <div class="table_list">
          <div v-for="t in filteredTableList" :key="t.tableName" class="table_row"
            :class="{ selected: selectedTableName === t.tableName }" @mousedown="onMouseDown($event, t)"
            @click="onTableClick(t)" @dblclick="onTableDblClick(t)">
            <a-checkbox :checked="checkedTables.has(t.tableName)" @change="e => toggleTable(t.tableName, e.target.checked)" />
            <div class="table_info">
              <div class="table_label">{{ t.tableLabelName }}</div>
              <div class="table_code">{{ t.tableName }}</div>
            </div>
          </div>
        </div>
      </div>
    </div>
    <div class="collapse_btn" @click="collapsed = !collapsed">
      <RightOutlined v-if="collapsed" />
      <LeftOutlined v-else />
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onBeforeUnmount } from 'vue'
import { message } from 'ant-design-vue'
import { moduleApi } from '@/api'
import SetModule from './setModule.vue'
import { mockModules, mockTables } from '../mockData.js'

const props = defineProps({
  getLf: Function,
})

const emits = defineEmits(['moduleChange', 'tableDblClick', 'tableClick', 'addTables'])

const collapsed = ref(false)
const activeTab = ref('modules')

const moduleList = ref([...mockModules])
const selectedModuleKeys = ref([mockModules[0]?.moduleId])
const currentModuleId = computed(() => selectedModuleKeys.value[0] || '')

const onModuleClick = ({ key }) => {
  if (key === currentModuleId.value) return
  emits('moduleChange', key)
}

const addModule = (data) => {
  const moduleId = `mod_${Date.now()}`
  const newModule = { moduleId, ...data }
  moduleList.value.push(newModule)
  selectedModuleKeys.value = [moduleId]
  emits('moduleChange', moduleId)
}

const editModule = (row, data) => {
  if (!row) return
  Object.assign(row, data)
}

const removeModule = async ({ moduleId }) => {
  if (moduleList.value.length <= 1) {
    message.warning('至少保留一个模块')
    return
  }
  const { code } = await moduleApi.remove(moduleId)
  if (code !== 0) return
  const idx = moduleList.value.findIndex(m => m.moduleId === moduleId)
  if (idx === -1) return
  moduleList.value.splice(idx, 1)
  if (selectedModuleKeys.value[0] === moduleId) {
    const fallback = moduleList.value[idx] || moduleList.value[idx - 1] || moduleList.value[0]
    if (fallback?.moduleId) {
      selectedModuleKeys.value = [fallback.moduleId]
      emits('moduleChange', fallback.moduleId)
    }
  }
  message.success('删除成功')
}

const setActiveModule = (moduleId) => {
  selectedModuleKeys.value = [moduleId]
}

const tableList = ref([...mockTables])
const checkedTables = ref(new Set())
const selectedTableName = ref('')
const searchText = ref('')

const filteredTableList = computed(() => {
  if (!searchText.value) return tableList.value
  const lowerSearch = searchText.value.toLowerCase()
  return tableList.value.filter(t =>
    t.tableName.toLowerCase().includes(lowerSearch) ||
    t.tableLabelName.toLowerCase().includes(lowerSearch)
  )
})

const isAllChecked = computed(() =>
  filteredTableList.value.length > 0 &&
  filteredTableList.value.every(t => checkedTables.value.has(t.tableName))
)

const checkedInFilterCount = computed(() =>
  filteredTableList.value.reduce((count, t) => count + (checkedTables.value.has(t.tableName) ? 1 : 0), 0)
)

const isIndeterminate = computed(() => {
  const count = checkedInFilterCount.value
  return count > 0 && count < filteredTableList.value.length
})

const toggleAll = (e) => {
  const filteredNames = filteredTableList.value.map(t => t.tableName)
  if (e.target.checked) {
    filteredNames.forEach(name => checkedTables.value.add(name))
  } else {
    filteredNames.forEach(name => checkedTables.value.delete(name))
  }
}

const toggleTable = (name, checked) => {
  if (checked) {
    checkedTables.value.add(name)
  } else {
    checkedTables.value.delete(name)
  }
}

const batchAdd = () => {
  const checkedNames = Array.from(checkedTables.value)
  const tables = tableList.value.filter(t => checkedNames.includes(t.tableName))
  emits('addTables', tables)
  checkedTables.value = new Set()
}

const onTableDblClick = (t) => {
  emits('tableDblClick', t)
}

const onTableClick = (t) => {
  selectedTableName.value = t.tableName
  emits('tableClick', t)
}

let mouseupHandler = null
const onMouseDown = (e, t) => {
  const lf = props.getLf?.()
  if (!lf || !lf.dnd) return

  e.preventDefault()

  lf.dnd.startDrag({
    type: 'T-node',
    properties: t,
  })

  const panel = e.target.closest('.module_panel')
  const panelRect = panel.getBoundingClientRect()

  const onMouseUp = (upEvent) => {
    if (upEvent.clientX < panelRect.right && lf.dnd.stopDrag) {
      lf.dnd.stopDrag()
    }
    document.removeEventListener('mouseup', onMouseUp)
    mouseupHandler = null
  }

  mouseupHandler = onMouseUp
  document.addEventListener('mouseup', onMouseUp)
}

onBeforeUnmount(() => {
  if (mouseupHandler) {
    document.removeEventListener('mouseup', mouseupHandler)
    mouseupHandler = null
  }
})

const selectTable = (tableName) => {
  selectedTableName.value = tableName
}

defineExpose({ setActiveModule, currentModuleId, selectTable })
</script>

<style scoped lang="less">
.module_panel {
  width: 350px;
  display: flex;
  position: relative;
  transition: width 0.2s;
  flex: auto;

  &.collapsed {
    width: 0;
  }

  .panel_content {
    display: flex;
    flex-direction: column;
    overflow: hidden;
    flex: auto;

    :deep(.ant-tabs-nav) {
      margin-bottom: 8px;
    }
  }

  .collapse_btn {
    position: absolute;
    right: -20px;
    top: 50%;
    transform: translateY(-50%);
    width: 20px;
    height: 50px;
    display: flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
    z-index: 5;
    font-size: 16px;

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
  padding: 0 5px;
}

:deep(.ant-menu) {
  border-inline-end: none !important;
  flex: auto;
  overflow: auto;
  background: none;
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

  :deep(span.anticon) {
    display: none;
    font-size: 20px;
  }
}

:deep(.ant-menu-item:hover) span.anticon {
  display: block;
}

.table_toolbar {
  flex: none;
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 8px 4px;

  .search_row {
    width: 100%;
  }

  .action_row {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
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
  border: 1px solid transparent;

  &:hover,
  &.selected {
    border: 1px solid #1677ff;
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
