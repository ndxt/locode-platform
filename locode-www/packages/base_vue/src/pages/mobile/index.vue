<template>
  <div class="panel_div">
    <div class="search">
      <a-radio-group v-model:value="params" @change="reload">
        <a-radio value="Android">Android</a-radio>
        <a-radio value="IOS">IOS</a-radio>
      </a-radio-group>
      <SetMobile @ok="reload" />
    </div>
    <Table ref="TableRef" column="systemMobileColumn" :query="mobileApi.list">
      <template #:operation="row">
        <a download :href="fileApi.download(row.fileId)">
          <CloudDownloadOutlined />
        </a>
        <SetMobile :row="row" @ok="reload" />
        <a-popconfirm :title="`删除（${row.ownApp}）？`" placement="topRight" @confirm="remove(row)">
          <DeleteOutlined class="red" />
        </a-popconfirm>
      </template>
    </Table>
  </div>
</template>

<script setup>
import { ref, onMounted } from 'vue'
import { message } from 'ant-design-vue'
import { mobileApi, fileApi } from '@/api'
import { Table } from '@/components'
import SetMobile from './operation/setMobile.vue'

const TableRef = ref(null)
const params = ref('Android')
const reload = async () => {
  await TableRef.value.reload({
    appType: params.value,
  }, null, {
    sort: 'createTime',
    order: 'desc',
  })
}
const remove = async ({ id }) => {
  const { code } = await mobileApi.remove(id)
  if (code === 0) {
    message.success('删除成功')
    await reload()
  }
}

onMounted(reload)
</script>


<style scoped lang="less">
.panel_div {
  flex-direction: column;

  .search {
    margin-bottom: 10px;
  }
}
</style>
