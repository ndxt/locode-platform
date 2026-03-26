<template>
  <Modal :title="`流程（${row.flowName}）版本`" :width="700" :footer="false" :after="after">
    <template #icon>
      <a-tooltip title="版本">
        <ProfileOutlined class="orange" />
      </a-tooltip>
    </template>
    <Table ref="TableRef" column="developFlowVersionColumn" :query="flowDefineApi.listVersions">
      <template #flowClass="row">{{ flowClass[row.flowClass] }}</template>
      <template #flowState="row">
        <a-tag :bordered="false" :color="flowState(row.flowState)?.color">
          {{ flowState(row.flowState)?.dataValue }}
        </a-tag>
      </template>
    </Table>
  </Modal>
</template>

<script setup>
import { ref, computed, nextTick } from 'vue'
import { useStore } from 'vuex'
import { flowDefineApi } from '@/api'
import { Modal, Table } from '@/components'

const props = defineProps({
  row: Object,
})
const store = useStore()
const TableRef = ref(null)
const flowState = computed(() => value => store.getters.getDict('FLOW_STATE').find(f => f.dataCode === value))
const flowClass = { R: '规则流程', F: '自由流程' }
const after = async read => {
  read()
  await nextTick()
  await TableRef.value.reload({
    flowCode: props.row.flowCode,
  })
}
</script>

<style scoped lang="less"></style>
