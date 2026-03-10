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
      <!-- 项目模块 Tab -->
      <div v-show="activeTab === 'modules'" class="tab_body">
        <a-menu v-model:selectedKeys="selectedModuleKeys" mode="inline" @click="onModuleClick">
          <a-menu-item v-for="m in moduleList" :key="m.moduleId">
            <div class="module_item">
              <span class="module_name">{{ m.moduleName }}</span>
              <SetModule :row="m" @ok="addModule" />
              <a-popconfirm :title="`删除（${m.moduleName}）？`" @confirm="removeModule(m)">
                <DeleteOutlined class="red" @click.stop />
              </a-popconfirm>
            </div>
          </a-menu-item>
        </a-menu>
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
            :class="{ selected: selectedTableName === t.tableName }" @mousedown="onMouseDown($event, t)"
            @click="onTableClick(t)" @dblclick="onTableDblClick(t)">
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
      <RightOutlined v-if="collapsed" />
      <LeftOutlined v-else />
    </div>
  </div>
</template>

<script setup>
import { ref, computed } from 'vue'
import { message } from 'ant-design-vue'
import { moduleApi } from '@/api'
import SetModule from './setModule.vue'
import { mockModules, mockTables } from '../mockData.js'

const props = defineProps({
  getLf: Function,
})

const emits = defineEmits(['moduleChange', 'tableDblClick', 'tableClick', 'addTables', 'dragTable'])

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

const editingModule = ref(null)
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
const removeModule = async ({ moduleId }) => {
  const { code } = await moduleApi.remove(moduleId)
  if (code === 0) {
    message.success('删除成功')
  }
}
const setActiveModule = (moduleId) => {
  selectedModuleKeys.value = [moduleId]
}

// ---- 项目表 ----
const tableList = ref([...mockTables])
const checkedTables = ref([])
const selectedTableName = ref('')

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

const onTableClick = (t) => {
  selectedTableName.value = t.tableName
  emits('tableClick', t)
}

const onMouseDown = (e, t) => {
  const lf = props.getLf()
  if (!lf || !lf.dnd) return

  e.preventDefault()

  // 开始拖拽
  lf.dnd.startDrag({
    type: 'T-node',
    properties: t
  })

  // 获取面板边界
  const panel = e.target.closest('.module_panel')
  const panelRect = panel.getBoundingClientRect()

  const onMouseUp = (upEvent) => {
    if (upEvent.clientX < panelRect.right) {
      // 鼠标在菜单内，取消拖拽
      if (lf.dnd.stopDrag) {
        lf.dnd.stopDrag()
      }
    }
    // 如果在外面，dnd 会自动处理添加节点

    // 移除监听器
    document.removeEventListener('mouseup', onMouseUp)
  }

  document.addEventListener('mouseup', onMouseUp)
}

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

  :deep(span.anticon) {
    display: none;
    font-size: 20px;
  }
}

:deep(.ant-menu-item:hover) span.anticon {
  display: block;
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
