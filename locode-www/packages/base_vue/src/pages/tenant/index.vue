<template>
  <div class="panel_div">
    <div class="left">
      <div class="search">
        <a-input-search allowClear v-model:value="tenantMenu.params" placeholder="请输入名称" @search="tenantMenu.reload" />
        <SetTenant @ok="tenantMenu.reload" />
        <SetQuota :row="tenantMenu.selected" @ok="tenantMenu.reload" />
      </div>
      <a-spin v-if="tenantMenu.loading" class="center" />
      <template v-else>
        <template v-if="tenantMenu.data.length">
          <a-menu :items="tenantMenu.data" :selectedKeys="[tenantMenu.selected?.topUnit]" mode="inline"
            @select="tenantMenu.select" />
          <a-pagination v-model:current="tenantMenu.page.current" v-model:pageSize="tenantMenu.page.pageSize"
            :total="tenantMenu.page.total" :showTotal="tenantMenu.page.showTotal"
            @change="tenantMenu.reload(tenantMenu.page)" style="margin-top: 10px;" />
        </template>
        <Empty v-else class="center" />
      </template>
    </div>

    <div class="right">
      <a-descriptions v-if="Object.keys(tenantMenu.selected).length">
        <a-descriptions-item label="Logo">
          <a-avatar :src="fileApi.preview(tenantMenu.selected?.logoFileId)">
            <template #icon>
              <UsergroupAddOutlined />
            </template>
          </a-avatar>
        </a-descriptions-item>
        <a-descriptions-item label="编码">{{ tenantMenu.selected.topUnit }}</a-descriptions-item>
        <a-descriptions-item label="名称">{{ tenantMenu.selected.tenantName }}</a-descriptions-item>
        <a-descriptions-item label="归属人">
          <UserSelect v-model="tenantMenu.selected.ownUser" readonly />
        </a-descriptions-item>
        <a-descriptions-item label="状态">
          <a-tag :bordered="false" :color="tenantStatus.color">{{ tenantStatus.text }}</a-tag>
        </a-descriptions-item>
        <a-descriptions-item label="应用数量">{{ tenantMenu.selected.appNumberLimit || 0 }}</a-descriptions-item>
        <a-descriptions-item label="数据库数量">{{ tenantMenu.selected.databaseNumberLimit || 0 }}</a-descriptions-item>
        <a-descriptions-item label="用户数量">{{ tenantMenu.selected.userNumberLimit || 0 }}</a-descriptions-item>
        <a-descriptions-item label="机构数量">{{ tenantMenu.selected.unitNumberLimit || 0 }}</a-descriptions-item>
        <a-descriptions-item label="数据空间">{{ tenantMenu.selected.dataSpaceLimit || 0 }}</a-descriptions-item>
        <a-descriptions-item label="文件空间">{{ tenantMenu.selected.fileSpaceLimit || 0 }}</a-descriptions-item>
        <a-descriptions-item label="描述">{{ tenantMenu.selected.tenantDesc }}</a-descriptions-item>
      </a-descriptions>
      <Empty v-else class="center" />
    </div>
  </div>
</template>

<script setup>
import { reactive, computed, onMounted } from 'vue'
import { message } from 'ant-design-vue'
import { tenantApi, fileApi } from '@/api'
import { Empty, UserSelect } from '@/components'
import SetTenant from './operation/setTenant.vue'
import SetQuota from './operation/setQuota.vue'

const tenantStatus = computed(() => {
  switch (tenantMenu.selected.tenantStatus) {
    case 'T':
      return { text: '正常', color: 'green' }
    case 'F':
      return { text: '异常', color: 'red' }
  }
})
const tenantMenu = reactive({
  loading: false,
  params: '',
  page: {
    current: 1,
    pageSize: 20,
    total: 0,
    showTotal: total => `总共 ${total} 条`,
  },
  data: [],
  selected: {},
  reload: async () => {
    tenantMenu.loading = true
    tenantMenu.data = []
    tenantMenu.selected = {}
    // Object.assign(tenantMenu.page, { current: 1, total: 0 })
    const { current: pageNo, pageSize } = tenantMenu.page
    const { code, data: { objList, pageDesc = {} } } = await tenantApi.list({
      '(like)tenantName_lk': tenantMenu.params,
      pageNo,
      pageSize,
    })
    if (code === 0 && objList && objList.length) {
      objList.forEach(v => (v.key = v.topUnit, v.label = v.tenantName))
      tenantMenu.data = objList
      const { totalRows } = pageDesc
      tenantMenu.page.total = totalRows || 0
      tenantMenu.select(tenantMenu.data[0])
    }
    tenantMenu.loading = false
  },
  select: async ({ topUnit }) => {
    tenantMenu.selected = {}
    const { code, data } = await tenantApi.get(topUnit)
    if (code === 0 && data) {
      tenantMenu.selected = data
    }
  },
  remove: async ({ topUnit }) => {
    const { code } = await tenantApi.remove(topUnit)
    if (code === 0) {
      message.success('注销成功')
      await tenantMenu.reload()
    }
  },
})

onMounted(tenantMenu.reload)
</script>

<style scoped lang="less">
.panel_div {
  .left {
    flex: 1;
    display: flex;
    flex-direction: column;
    overflow: hidden;

    .search {
      display: flex;
      justify-content: space-between;
      align-items: center;
    }

    .ant-menu {
      margin-top: 10px;
      overflow: hidden auto;
      flex: auto;
      background: none;
      border: none;

      :deep(.ant-menu-item) {
        height: 30px;
      }
    }

    .ant-pagination {
      text-align: right;
    }
  }

  .right {
    flex: 2;
    display: flex;
    flex-direction: column;
    margin-left: 20px;
    overflow: hidden;
  }
}
</style>
