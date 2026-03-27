<template>
  <Modal :title="`流程（${row.flowName}）实例`" wrapClassName="full-modal" :footer="false" :after="after"
    :bodyStyle="{ flexDirection: 'column' }">
    <template #icon>
      <a-tooltip title="实例">
        <DeploymentUnitOutlined class="orange" />
      </a-tooltip>
    </template>
    <Form layout="inline" :items="developFlowItems.reloadFlowInstanceItem({ reload, userResult })" :data="params"
      @finish="reload" style="margin-bottom: 10px">
      <template #operation>
        <SetFlowInstance :parent="row" :userOptions="userOptions" @ok="reload" />
      </template>
    </Form>
    <Table ref="TableRef" column="developFlowInstanceColumn" :query="flowManagerApi.list"
      :selection="{ type: 'checkbox' }">
    </Table>
  </Modal>
</template>

<script setup>
import { ref, reactive, nextTick } from 'vue'
import { message } from 'ant-design-vue'
import { flowManagerApi } from '@/api'
import { Modal, Form, Table } from '@/components'
import { developFlowItems } from '../../form_items'
import SetFlowInstance from './setFlowInstance.vue'

const props = defineProps({
  row: Object,
})
const TableRef = ref(null)
const params = reactive({})
const userOptions = ref([])
const after = async read => {
  read()
  reload()
}
const reload = async () => {
  await nextTick()
  // await TableRef.value.reload(params)
}
const userResult = data => userOptions.value = data
const remove = async ({ flowInstId }) => {
  const { code } = await flowManagerApi.remove(flowInstId)
  if (code === 0) {
    message.success('删除成功')
    await reload()
  }
}
</script>

<style scoped lang="less"></style>