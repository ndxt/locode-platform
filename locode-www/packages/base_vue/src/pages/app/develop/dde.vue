<template>
  <Form layout="inline" :items="developDdeItems.reloadDdeItem" :data="params" @finish="reload"
    style="margin-bottom: 10px">
    <template #operation>
      <SetDde :typeOptions="typeOptions" :levelOptions="levelOptions" @ok="reload" />
    </template>
  </Form>
  <Table ref="TableRef" column="developDdeColumn" :query="ddeApi.list">
    <template #optName="row">
      <a-tooltip title="查看" placement="left">
        <div class="to" @click="to(row)">{{ row.optName }}</div>
      </a-tooltip>
    </template>
    <template #taskType="row">{{ taskType(row.taskType) }}</template>
    <template #logLevel="row">
      <a-tag :bordered="false" :color="logLevel(row.logLevel)?.color">
        {{ logLevel(row.logLevel)?.label }}
      </a-tag>
    </template>
    <template #operation="row">
      <template v-if="!row.publishTime">
        <SetDde :row="row" :typeOptions="typeOptions" :levelOptions="levelOptions" @ok="reload" />
        <a-popconfirm :title="`发布（${row.optName}）？`" placement="left" @confirm="publish(row)">
          <a-tooltip title="发布">
            <SendOutlined class="orange" />
          </a-tooltip>
        </a-popconfirm>
      </template>
      <a-popconfirm :title="`删除（${row.optName}）？`" placement="topRight" @confirm="remove(row)">
        <DeleteOutlined class="red" />
      </a-popconfirm>
    </template>
  </Table>
</template>

<script setup>
import { ref, reactive, computed, nextTick, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useStore } from 'vuex'
import { message } from 'ant-design-vue'
import { ddeApi } from '@/api'
import { getCache } from '@/utils'
import { Form, Table } from '@/components'
import { developDdeItems } from '../form_items'
import SetDde from './operation/setDde.vue'

const route = useRoute()
const store = useStore()
const TableRef = ref(null)
const userInfo = getCache('userInfo')
const applicationId = computed(() => store.state.appInfo?.applicationId || '')
const moduleId = computed(() => route.query.moduleId || '')
const taskType = computed(value => () => typeOptions.find(f => f.value === value)?.label)
const logLevel = computed(value => () => levelOptions.find(f => f.value === value))
const params = reactive({})
const typeOptions = [
  { value: 'G', label: 'GET请求' },
  { value: 'P', label: 'POST请求' },
  { value: 'U', label: 'PUT请求' },
  { value: 'D', label: 'DELETE请求' },
  { value: 'T', label: '定时任务' },
  { value: 'M', label: '消息触发任务' },
  { value: 'S', label: '子模块' },
]
const levelOptions = [
  { value: '1', label: 'ERROR', color: 'blue' },
  { value: '3', label: 'INFO', color: 'orange' },
  { value: '7', label: 'DEBUG', color: 'red' },
]
const reload = async () => {
  await nextTick()
  if (!applicationId.value || !moduleId.value) return
  await TableRef.value?.reload({
    topUnit: userInfo.topUnit,
    applicationId: applicationId.value,
    moduleId: moduleId.value,
    '(like)optName_lk': params.optName,
  })
}
const to = () => { }
const publish = async ({ optApiId }) => {
  const { code } = await ddeApi.publish({
    optApiId,
    applicationId: applicationId.value,
    topUnit: userInfo.topUnit,
  })
  if (code === 0) {
    message.success('发布成功')
    await reload()
  }
}
const remove = async ({ optApiId }) => {
  const { code } = await ddeApi.recycle(optApiId)
  if (code === 0) {
    message.success('删除成功')
    await reload()
  }
}

watch(() => moduleId.value, reload, { immediate: true })
</script>

<style scoped lang="less"></style>
