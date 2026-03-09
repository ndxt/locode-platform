<template>
  <a-drawer :title="`项目历史版本（${projectName}）`" :width="700" :open="visible" @close="visible = false">
    <div style="margin-bottom: 10px;">
      <SetHistoryVersion :projectName="projectName" @ok="addVersion" />
    </div>
    <Table ref="TableRef" column="historyVersionColumn" :data="versionList">
      <template #operation="row">
        <a-tooltip title="导出">
          <ExportOutlined class="blue" @click="exportVersion(row)" />
        </a-tooltip>
        <SetHistoryVersion :row="row" :projectName="projectName" @ok="(data) => editVersion(row, data)" />
        <a-popconfirm title="一旦回退成功，将会覆盖当前项目所有信息，请谨慎操作！" @confirm="rollback(row)" placement="topRight">
          <a-tooltip title="回退">
            <RollbackOutlined class="orange" />
          </a-tooltip>
        </a-popconfirm>
        <a-popconfirm :title="`删除（${row?.versionLabel}）？`" @confirm="remove(row)" placement="topRight">
          <DeleteOutlined class="red" />
        </a-popconfirm>
      </template>
    </Table>
  </a-drawer>
</template>

<script setup>
import { ref, nextTick, toRaw } from 'vue'
import { useStore } from 'vuex'
import { message } from 'ant-design-vue'
import dayjs from 'dayjs'
import { Table } from '@/components'
import SetHistoryVersion from './setHistoryVersion.vue'
import { getDB, setDB } from '@/utils'

const { logicFlow: _dbKey } = useStore().state.config.DB.keys
const loadHistory = async () => (await getDB(_dbKey))?.history || []
const saveHistory = async (list) => {
  const cache = await getDB(_dbKey) || {}
  cache.history = JSON.parse(JSON.stringify(toRaw(list)))
  await setDB(_dbKey, cache)
}

const props = defineProps({
  projectName: { type: String, default: '未命名项目' },
  getGraphData: { type: Function, default: () => null },
})
const emits = defineEmits(['rollback'])

const visible = ref(false)
const TableRef = ref(null)
const versionList = ref([])

const open = async () => {
  versionList.value = await loadHistory()
  visible.value = true
}

const addVersion = async ({ versionLabel, noteInfo }) => {
  versionList.value.unshift({
    versionLabel,
    noteInfo,
    createTime: dayjs().format('YYYY-MM-DD HH:mm:ss'),
    graphData: props.getGraphData(),
  })
  await saveHistory(versionList.value)
  await nextTick()
  TableRef.value?.reload()
}

const editVersion = async (row, { versionLabel, noteInfo }) => {
  Object.assign(row, { versionLabel, noteInfo })
  await saveHistory(versionList.value)
  await nextTick()
  TableRef.value?.reload()
}

const exportVersion = (row) => {
  const data = row.graphData
  if (!data) {
    message.warning('该版本无数据')
    return
  }
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `${row.versionLabel}.json`
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
  message.success('导出成功')
}

const rollback = (row) => {
  if (!row.graphData) {
    message.warning('该版本无数据')
    return
  }
  emits('rollback', row.graphData)
  message.success('已回退到该版本')
}

const remove = async (row) => {
  const idx = versionList.value.indexOf(row)
  if (idx > -1) versionList.value.splice(idx, 1)
  await saveHistory(versionList.value)
  TableRef.value?.reload()
  message.success('删除成功')
}

defineExpose({ open })
</script>

<style scoped lang="less"></style>
