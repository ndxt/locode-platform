<template>
  <Form layout="inline" :items="developDdeItems.reloadDdeItem({ reload })" :data="params" @finish="reload"
    style="margin-bottom: 10px">
    <template #operation>
      <SetDde @ok="reload" />
    </template>
  </Form>
  <Table ref="TableRef" column="developDdeColumn" :query="ddeApi.query">
    <template #optName="row">
      <a-tooltip title="查看" placement="left">
        <div class="to" @click="to(row)">{{ row.optName }}</div>
      </a-tooltip>
    </template>
    <template #ddeState="row">
      <a-tag v-if="row.publishTime" :bordered="false" color="blue">已发布</a-tag>
    </template>
    <template #taskType="row">{{ taskType(row.taskType) }}</template>
    <template #logLevel="row">
      <a-tag :bordered="false" :color="logLevel(row.logLevel)?.color">
        {{ logLevel(row.logLevel)?.dataValue }}
      </a-tag>
    </template>
    <template #operation="row">
      <template v-if="!row.publishTime">
        <SetDde :row="row" @ok="reload" />
        <CopyChunk type="dde" :row="row" @ok="reload" />
        <a-popconfirm :title="`发布（${row.optName}）？`" placement="left" @confirm="publish(row)">
          <a-tooltip title="发布">
            <SendOutlined class="orange" />
          </a-tooltip>
        </a-popconfirm>
      </template>
      <SetDdePower v-else :row="row" @ok="reload" />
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
import { DeleteOutlined, SendOutlined } from '@ant-design/icons-vue'
import { ddeApi } from '@/api'
import { Form, Table } from '@/components'
import { developDdeItems } from '../form_items'
import SetDde from './operation/setDde.vue'
import CopyChunk from './operation/copyChunk.vue'
import SetDdePower from './operation/setDdePower.vue'

const route = useRoute()
const store = useStore()
const TableRef = ref(null)
const moduleId = computed(() => route.query.moduleId || '')
const taskType = computed(() => value => store.getters.getDict('DDE_TYPE').find(f => f.dataCode === value)?.dataValue)
const logLevel = computed(() => value => store.getters.getDict('DDE_LOG_LEVEL').find(f => f.dataCode === value))
const params = reactive({})
const reload = async () => {
  await nextTick()
  if (!moduleId.value) return
  await TableRef.value?.reload({
    moduleId: moduleId.value,
    ...params,
    // '(like)optName_lk': params.optName,
  })
}
const to = () => {
  window.open(`https://cloud.centit.com/locode/shenbi/?mode=shell`)
}
const publish = async ({ optApiId }) => {
  const { code } = await ddeApi.publish(optApiId)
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
