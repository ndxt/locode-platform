<template>
  <Modal title="流程版本" :width="860" :footer="false" :after="after">
    <template #icon>
      <span class="hidden_trigger" />
    </template>
    <a-table :columns="columns" :dataSource="dataSource" :loading="loading" :pagination="false" size="small"
      rowKey="key" />
  </Modal>
</template>

<script setup>
import { ref } from 'vue'
import { flowDefineApi } from '@/api'
import { Modal } from '@/components'

const current = ref(null)
const loading = ref(false)
const dataSource = ref([])

const columns = [
  { title: '版本', dataIndex: 'flowVersion', width: 80, align: 'center' },
  { title: '状态', dataIndex: 'flowState', width: 80, align: 'center' },
  { title: '名称', dataIndex: 'flowName' },
  { title: '发布人', dataIndex: 'lastUpdator', width: 120, align: 'center' },
  { title: '更新时间', dataIndex: 'lastUpdateTime', width: 170, align: 'center' },
]

const open = row => {
  current.value = row || null
}

const after = async read => {
  read()
  if (!current.value?.flowCode) return
  loading.value = true
  const { code, data } = await flowDefineApi.listVersions(current.value.flowCode)
  if (code === 0) {
    const list = data?.objList || data || []
    dataSource.value = list.map((m, i) => ({
      ...m,
      key: `${m.flowCode || ''}_${m.flowVersion || i}`,
    }))
  } else {
    dataSource.value = []
  }
  loading.value = false
}

defineExpose({
  open,
})
</script>

<style scoped lang="less">
.hidden_trigger {
  display: none;
}
</style>
