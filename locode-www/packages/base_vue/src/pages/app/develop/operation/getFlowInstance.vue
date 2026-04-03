<template>
  <Modal :title="`流程（${row.flowName}）实例`" wrapClassName="full-modal" :footer="false" :after="after"
    :bodyStyle="{ flexDirection: 'column', height: 'calc(100vh - 120px)' }">
    <template #icon>
      <a-tooltip title="实例">
        <DeploymentUnitOutlined class="orange" />
      </a-tooltip>
    </template>
    <Form layout="inline" :items="developFlowItems.reloadFlowInstanceItem({ reload, userResult })" :data="params"
      @finish="reload">
      <template #operation>
        <SetFlowInstance :parent="row" :userOptions="userOptions" @ok="reload" />
      </template>
    </Form>
    <div style="margin-bottom: 10px;">
      <a-popconfirm title="批量删除选中项？" :disabled="!selected.length" @confirm="removeBatch">
        <a-button size="small" :disabled="!selected.length" class="red">批量删除</a-button>
      </a-popconfirm>
    </div>
    <Table ref="TableRef" column="developFlowInstanceColumn" :query="flowManagerApi.list"
      :selection="{ type: 'checkbox' }" @select="rows => selected = rows">
      <template #instState="row">
        <a-tag :bordered="false" :color="instState(row.instState)?.color">
          {{ instState(row.instState)?.dataValue }}
        </a-tag>
      </template>
      <template #operation="row">
        <template v-if="row.instState === 'N'">
          <a-popconfirm :title="`暂停（${row.flowOptName}）？`" placement="left" @confirm="suspend(row)">
            <a-tooltip title="暂停">
              <PauseCircleOutlined class="orange" />
            </a-tooltip>
          </a-popconfirm>
          <a-popconfirm :title="`强制结束（${row.flowOptName}）？`" placement="left" @confirm="stop(row)">
            <a-tooltip title="强制结束">
              <StopOutlined class="red" />
            </a-tooltip>
          </a-popconfirm>
        </template>
        <template v-else-if="row.instState === 'P'">
          <a-popconfirm :title="`唤醒（${row.flowOptName}）？`" placement="left" @confirm="activate(row)">
            <a-tooltip title="唤醒">
              <PlayCircleOutlined class="green" />
            </a-tooltip>
          </a-popconfirm>
          <a-popconfirm :title="`重新运行（${row.flowOptName}）？`" placement="left" @confirm="restart(row)">
            <a-tooltip title="重新运行">
              <ReloadOutlined class="orange" />
            </a-tooltip>
          </a-popconfirm>
        </template>
        <a-popconfirm :title="`删除（${row.flowOptName}）？`" @confirm="remove(row)" placement="topRight">
          <DeleteOutlined class="red" />
        </a-popconfirm>
      </template>
    </Table>
  </Modal>
</template>

<script setup>
import { ref, reactive, computed, nextTick } from 'vue'
import { useStore } from 'vuex'
import { message } from 'ant-design-vue'
import { flowManagerApi } from '@/api'
import { Modal, Form, Table } from '@/components'
import { developFlowItems } from '../../form_items'
import SetFlowInstance from './setFlowInstance.vue'

const props = defineProps({
  row: Object,
})
const TableRef = ref(null)
const store = useStore()
const appInfo = computed(() => store.state.appInfo)
const instState = computed(() => value => store.getters.getDict('FLOW_INSTANCE_STATE').find(f => f.dataCode === value))
const params = reactive({})
const selected = ref([])
const userOptions = ref([])
const after = async read => {
  Object.assign(params, { applicationId: appInfo.value.applicationId })
  read()
  reload()
}
const reload = async () => {
  await nextTick()
  await TableRef.value.reload(params)
}
const userResult = data => userOptions.value = data
const suspend = async ({ flowInstId }) => {
  const { code } = await flowManagerApi.setSuspend({ flowInstId })
  if (code === 0) {
    message.success('已暂停')
    await reload()
  }
}
const activate = async ({ flowInstId }) => {
  const { code } = await flowManagerApi.setActivate({ flowInstId })
  if (code === 0) {
    message.success('已唤醒')
    await reload()
  }
}
const stop = async ({ flowInstId }) => {
  const { code } = await flowManagerApi.setStop({ flowInstId })
  if (code === 0) {
    message.success('已强制结束')
    await reload()
  }
}
const restart = async ({ flowInstId }) => {
  const { code } = await flowManagerApi.setRestart({ flowInstId })
  if (code === 0) {
    message.success('已重新运行')
    await reload()
  }
}
const remove = async ({ flowInstId }) => {
  const { code } = await flowManagerApi.remove(flowInstId)
  if (code === 0) {
    message.success('删除成功')
    await reload()
  }
}
const removeBatch = async () => {
  const { code } = await flowManagerApi.removeBatch(selected.value.map(m => m.flowInstId))
  if (code === 0) {
    message.success('删除成功')
    await reload()
  }
}
</script>

<style scoped lang="less"></style>