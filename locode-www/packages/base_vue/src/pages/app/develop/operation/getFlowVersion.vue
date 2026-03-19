<template>
  <Modal title="流程版本" :width="900" :footer="false" :after="after">
    <template #icon>
      <a-tooltip title="版本" placement="top">
        <ProfileOutlined class="orange" />
      </a-tooltip>
    </template>
    <Table ref="TableRef" column="developFlowVersionColumn" :query="flowDefineApi.listVersions">
      <template #flowState="row">
        <a-tag :bordered="false" :color="flowState[row.flowState].color">
          {{ flowState[row.flowState].text }}
        </a-tag>
      </template>
    </Table>
  </Modal>
</template>

<script setup>
import { ref, nextTick } from 'vue'
import { flowDefineApi } from '@/api'
import { Modal, Table } from '@/components'

const props = defineProps({
  row: Object,
  flowState: Object,
})
const TableRef = ref(null)
const after = async read => {
  read()
  await nextTick()
  await TableRef.value.reload({
    flowCode: props.row.flowCode,
  })
}
</script>

<style scoped lang="less"></style>
