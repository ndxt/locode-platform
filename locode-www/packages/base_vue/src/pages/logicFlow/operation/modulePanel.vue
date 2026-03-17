<template>
  <div class="module_panel" :class="{ collapsed }">
    <div v-if="!collapsed" class="panel_content">
      <a-tabs v-model:activeKey="activeTab" size="small">
        <a-tab-pane key="modules" :tab="`项目模块（${moduleList.length}）`" />
        <a-tab-pane key="tables" :tab="`项目表（${tableList.length}）`" />
        <template #rightExtra>
          <SetModule v-if="activeTab === 'modules'" :applicationId="applicationId" :onSaved="onAddModuleSaved" />
        </template>
      </a-tabs>
      <div v-show="activeTab === 'modules'" class="tab_body">
        <a-spin :spinning="loadingModules">
          <a-menu :selectedKeys="selectedModuleKeys" mode="inline" @click="onModuleClick">
            <a-menu-item v-for="m in moduleList" :key="m.moduleId">
              <div class="module_item">
                <span class="module_name">{{ m.moduleName }}</span>
                <template v-if="!['A', 'C'].includes(m.moduleType)">
                  <SetModule :row="m" :applicationId="applicationId" :onSaved="(data) => onEditModuleSaved(m, data)" />
                  <a-popconfirm :title="`删除（${m.moduleName}）？`" @confirm="() => removeModule(m)">
                    <DeleteOutlined class="red" @click.stop />
                  </a-popconfirm>
                </template>
              </div>
            </a-menu-item>
          </a-menu>
        </a-spin>
      </div>
      <div v-show="activeTab === 'tables'" class="tab_body">
        <div class="table_toolbar">
          <ResourceSelect v-model:value="selectedResourceId" :applicationId="applicationId" resourceType="1"
            :allowClear="false" placeholder="请选择资源库" style="width: 100%;" @change="onResourceChange" />
          <a-input v-model:value="searchText" placeholder="搜索表名或标签" allow-clear />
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
            <a-checkbox :checked="checkedTables.has(t.tableName)"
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
      <RightOutlined v-if="collapsed" />
      <LeftOutlined v-else />
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onBeforeUnmount, watch, onMounted } from 'vue'
import { message } from 'ant-design-vue'
import { moduleApi, tableApi } from '@/api'
import { ResourceSelect } from '@/components'
import SetModule from './setModule.vue'

const props = defineProps({
  getLf: Function,
  applicationId: { type: String, default: '' },
})

const emits = defineEmits([
  'moduleChange',
  'tableDblClick',
  'tableClick',
  'addTables',
])

const collapsed = ref(false)
const activeTab = ref('modules')
const moduleList = ref([])
const loadingModules = ref(false)
const selectedModuleKeys = ref([])
const currentModuleId = computed(() => selectedModuleKeys.value[0] || '')

const onModuleClick = ({ key }) => {
  if (key === currentModuleId.value) return
  selectedModuleKeys.value = [key]
  emits('moduleChange', key)
}

const syncActiveModule = (preferredId = '') => {
  const moduleIds = moduleList.value.map(m => m.moduleId)
  const nextId = [preferredId, currentModuleId.value, moduleIds[0]].find(id => id && moduleIds.includes(id)) || ''
  if (nextId === currentModuleId.value) return
  selectedModuleKeys.value = nextId ? [nextId] : []
  emits('moduleChange', nextId)
}

const loadModules = async (preferredId = '') => {
  if (!props.applicationId) {
    moduleList.value = []
    syncActiveModule('')
    return
  }
  loadingModules.value = true
  const { code, data } = await moduleApi.list({ applicationId: props.applicationId })
  loadingModules.value = false
  if (code !== 0) return
  moduleList.value = Array.isArray(data) ? data : []
  syncActiveModule(preferredId)
}

const onAddModuleSaved = async (saved) => {
  await loadModules(saved?.moduleId)
}

const onEditModuleSaved = (row, saved) => {
  Object.assign(row, {
    moduleName: saved?.moduleName || row.moduleName,
    moduleDesc: saved?.moduleDesc || row.moduleDesc,
  })
}

const removeModule = async (row) => {
  if (['A', 'C'].includes(row?.moduleType)) return
  if (moduleList.value.length <= 1) {
    message.warning('至少保留一个模块')
    return
  }
  const { code } = await moduleApi.remove(row.moduleId)
  if (code !== 0) return
  message.success('删除成功')
  const preferred = currentModuleId.value === row.moduleId ? '' : currentModuleId.value
  await loadModules(preferred)
}

const tableList = ref([])
const selectedResourceId = ref('')
const checkedTables = ref(new Set())
const selectedTableName = ref('')
const searchText = ref('')
const tableDetailCache = new Map()

const loadTables = async () => {
  if (!selectedResourceId.value) {
    tableList.value = []
    checkedTables.value = new Set()
    selectedTableName.value = ''
    tableDetailCache.clear()
    return
  }
  const { code, data } = await tableApi.list({
    databaseId: selectedResourceId.value,
    pageSize: -1,
  })
  if (code !== 0) return
  const list = Array.isArray(data) ? data : (data?.objList || [])
  tableList.value = list
  tableDetailCache.clear()
  const validNames = new Set(list.map(t => t.tableName))
  checkedTables.value = new Set(Array.from(checkedTables.value).filter(name => validNames.has(name)))
  if (selectedTableName.value && !validNames.has(selectedTableName.value)) {
    selectedTableName.value = ''
  }
}

const fillTableMetadata = async (table) => {
  if (!table?.tableId) return table
  if (tableDetailCache.has(table.tableId)) {
    return { ...table, ...tableDetailCache.get(table.tableId) }
  }
  const { code, data } = await tableApi.get(table.tableId)
  if (code !== 0 || !data) return table
  const detail = {
    ...data,
    metadataJson: data.metadataJson || { columns: [], indexes: [] },
  }
  tableDetailCache.set(table.tableId, detail)
  return { ...table, ...detail }
}

const onResourceChange = (value) => {
  selectedResourceId.value = value || ''
  loadTables()
}

const filteredTableList = computed(() => {
  if (!searchText.value) return tableList.value
  const lowerSearch = searchText.value.toLowerCase()
  return tableList.value.filter(t =>
    String(t.tableName || '').toLowerCase().includes(lowerSearch) ||
    String(t.tableLabelName || '').toLowerCase().includes(lowerSearch)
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

const batchAdd = async () => {
  const checkedNames = Array.from(checkedTables.value)
  const tables = tableList.value.filter(t => checkedNames.includes(t.tableName))
  const tablesWithMetadata = await Promise.all(tables.map(fillTableMetadata))
  const lf = props.getLf?.()
  const exists = new Set((lf?.getGraphData()?.nodes || []).map(n => n.properties?.tableName || n.id))
  const pendingTables = tablesWithMetadata.filter(t => !exists.has(t.tableName))
  const skipped = tablesWithMetadata.length - pendingTables.length
  if (!pendingTables.length) {
    message.info('所选项目表已存在')
    return
  }
  if (skipped > 0) {
    message.info(`已跳过 ${skipped} 个已存在项目表`)
  }
  emits('addTables', pendingTables)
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
const onMouseDown = async (e, t) => {
  const lf = props.getLf?.()
  if (!lf || !lf.dnd) return

  e.preventDefault()
  const tableData = await fillTableMetadata(t)

  lf.dnd.startDrag({
    type: 'T-node',
    properties: tableData,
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

onMounted(() => {
  loadModules()
})

watch(() => props.applicationId, () => {
  selectedResourceId.value = ''
  tableList.value = []
  checkedTables.value = new Set()
  selectedTableName.value = ''
  loadModules()
})

defineExpose({ selectTable })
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
