<template>
  <Form layout="inline" :items="developPageItems.reloadPageItem" :data="params" @finish="reload"
    style="margin-bottom: 10px">
    <template #operation>
      <SetPage @ok="reload" />
    </template>
  </Form>
  <Table ref="TableRef" column="developPageColumn" :query="pageApi.query">
    <template #pageName="row">
      <a-tooltip title="查看" placement="left">
        <div class="to" @click="to(row)">{{ row.pageName }}</div>
      </a-tooltip>
    </template>
    <template #pageState="row">
      <a-tag v-if="row.publishTime" :bordered="false" color="blue">已发布</a-tag>
    </template>
    <template #operation="row">
      <template v-if="!row.publishTime">
        <SetPage :row="row" @ok="reload" />
        <CopyChunk type="page" :row="row" @ok="reload" />
        <a-popconfirm :title="`发布（${row.pageName}）？`" placement="left" @confirm="publish(row)">
          <a-tooltip title="发布">
            <SendOutlined class="orange" />
          </a-tooltip>
        </a-popconfirm>
      </template>
      <a-popconfirm :title="`删除（${row.pageName}）？`" placement="topRight" @confirm="remove(row)">
        <DeleteOutlined class="red" />
      </a-popconfirm>
    </template>
  </Table>
</template>

<script setup>
import { ref, reactive, computed, nextTick, watch } from 'vue'
import { useRoute } from 'vue-router'
import { message } from 'ant-design-vue'
import { pageApi } from '@/api'
import { Form, Table } from '@/components'
import { developPageItems } from '../form_items'
import SetPage from './operation/setPage.vue'
import CopyChunk from './operation/copyChunk.vue'

const route = useRoute()
const TableRef = ref(null)
const moduleId = computed(() => route.query.moduleId || '')
const params = reactive({})
const reload = async () => {
  await nextTick()
  if (!moduleId.value) return
  await TableRef.value?.reload({
    moduleId: moduleId.value,
    ...params,
    // '(like)pageName_lk': params.pageName,
  })
}
const to = () => {
  window.open(`https://cloud.centit.com/locode/shenbi/?mode=shell`)
}
const publish = async ({ pageId }) => {
  const { code } = await pageApi.publish(pageId)
  if (code === 0) {
    message.success('发布成功')
    await reload()
  }
}
const remove = async ({ pageId }) => {
  const { code } = await pageApi.recycle(pageId)
  if (code === 0) {
    message.success('删除成功')
    await reload()
  }
}

watch(() => moduleId.value, reload, { immediate: true })
</script>

<style scoped lang="less"></style>
