<template>
  <Modal :attrs="{ title: '搜索并加入租户', width: 600, footer: null }">
    <template #icon>
      <a-button size="small">加入租户</a-button>
    </template>

    <a-form :model="formData" layout="inline" :rules="formRule" @finish="search" style="margin-bottom: 10px">
      <a-form-item name="unitName" label="租户名称">
        <a-input v-model:value="formData.unitName" />
      </a-form-item>
      <a-form-item>
        <a-button type="primary" htmlType="submit">搜索</a-button>
      </a-form-item>
    </a-form>

    <Table ref="TableRef" :attrs="{ rowKey: 'topUnit' }" column="personalTenantColumn" :query="tenantApi.listTopUnit">
      <template #operate="row">
        <a-popconfirm :title="`申请加入租户（${row.tenantName}）?`" @confirm="apply(row.topUnit)">
          <a-tooltip title="申请加入" placement="right">
            <UserAddOutlined class="blue" />
          </a-tooltip>
        </a-popconfirm>
      </template>
    </Table>
  </Modal>
</template>

<script setup>
import { ref, reactive, computed, defineEmits } from 'vue'
import { useStore } from 'vuex'
import { message } from 'ant-design-vue'
import { tenantApi } from '@/api'
import { Modal, Table } from '@/components'

const emits = defineEmits(['ok'])
const TableRef = ref(null)
const store = useStore()
const userInfo = computed(() => store.state.userInfo)
const formData = reactive({})
const formRule = {
  unitName: [{ required: true, message: '请输入租户名称' }],
}
const search = async () => {
  const { unitName } = formData
  await TableRef.value.reload({
    params: { unitName },
  })
}
const apply = async topUnit => {
  const { code, data, message: msg } = await tenantApi.applyJoinTenant({
    topUnit,
    inviterUserCode: userInfo.value.userCode,
    applyType: 'U',
  })
  if (code === 0) {
    message.success(msg)
    emits('ok')
  }
}
</script>

<style scoped lang="less"></style>