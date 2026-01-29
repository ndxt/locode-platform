<template>
  <Modal title="邀请用户" :width="1000" :footer="null">
    <template #icon>
      <a-button class="orange">邀请</a-button>
    </template>
    <Form layout="inline" :items="reloadInviteUserItem" :data="formData" @finish="reload" style="margin-bottom: 10px" />
    <Table ref="TableRef" column="systemUserColumn" :query="userApi.exactQueryUser">
      <template #operation="row">
        <a-tooltip title="已邀请" placement="right">
          <CheckOutlined v-if="row.invited" class="green" style="cursor: default;" />
        </a-tooltip>
        <a-popconfirm :title="`邀请用户（${row.userName}）加入租户（${unit.unitName}）？`" @confirm="invite(row)">
          <a-tooltip title="邀请加入" placement="right">
            <UserAddOutlined v-if="!row.invited" class="orange" />
          </a-tooltip>
        </a-popconfirm>
      </template>
    </Table>
  </Modal>
</template>

<script setup>
import { ref, reactive } from 'vue'
import { message } from 'ant-design-vue'
import { userApi, orgApi } from '@/api'
import { Modal, Form, Table } from '@/components'
import { reloadInviteUserItem } from '../form_items'

const props = defineProps({
  unit: Object,
})
const emits = defineEmits(['ok'])
const TableRef = ref(null)
const formData = reactive({})
const reload = async () => {
  await TableRef.value.reload(formData)
}
const invite = async row => {
  const { userCode } = row
  const { topUnit, unitCode } = props.unit
  const { code, message: msg } = await orgApi.inviteUser({
    topUnit,
    unitCode,
    userCode,
    applyType: 'T',
  })
  if (code === 0) {
    row.invited = true
    message.success(msg || '邀请成功')
    emits('ok')
  }
}
</script>

<style scoped lang="less"></style>
