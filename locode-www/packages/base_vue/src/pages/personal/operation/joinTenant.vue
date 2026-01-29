<template>
  <Modal title="搜索并申请加入租户" :width="600" :footer="null" :close="close">
    <template #icon>
      <a-button class="green" size="small">加入租户</a-button>
    </template>
    <Form ref="FormRef" layout="inline" :items="reloadJoinTenantItem" :data="formData" @finish="reload"
      style="margin-bottom: 10px" />
    <Table ref="TableRef" column="personalTenantColumn" :query="tenantApi.listTopUnit">
      <template #operate="row">
        <a-tooltip title="已申请" placement="right">
          <CheckOutlined v-if="row.applied" class="green" style="cursor: default;" />
        </a-tooltip>
        <a-popconfirm :title="`申请加入租户（${row.tenantName}）?`" @confirm="apply(row)">
          <a-tooltip title="申请加入" placement="right">
            <UserAddOutlined v-if="!row.applied" class="orange" />
          </a-tooltip>
        </a-popconfirm>
      </template>
    </Table>
  </Modal>
</template>

<script setup>
import { ref, reactive, computed } from 'vue'
import { useStore } from 'vuex'
import { message } from 'ant-design-vue'
import { tenantApi, personalApi } from '@/api'
import { Modal, Form, Table } from '@/components'
import { reloadJoinTenantItem } from '../form_items'

const emits = defineEmits(['ok'])
const FormRef = ref(null)
const TableRef = ref(null)
const store = useStore()
const userInfo = computed(() => store.state.userInfo)
const formData = reactive({})
const reload = async () => {
  await TableRef.value.reload(formData)
}
const apply = async row => {
  const { code, message: msg } = await personalApi.applyJoinTenant({
    topUnit: row.topUnit,
    inviterUserCode: userInfo.value.userCode,
    applyType: 'U',
  })
  if (code === 0) {
    row.applied = true
    message.success(msg || '申请成功')
    emits('ok')
  }
}
const close = () => {
  FormRef.value?.Form.resetFields()
}
</script>

<style scoped lang="less"></style>
