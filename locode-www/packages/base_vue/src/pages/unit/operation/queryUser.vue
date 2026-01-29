<template>
  <Modal title="搜索并邀请用户加入" :width="1000" :footer="null" :close="close">
    <template #icon>
      <a-button class="orange">邀请</a-button>
    </template>
    <Form ref="FormRef" layout="inline" :items="queryUserItem" :data="formData" @finish="reload"
      style="margin-bottom: 10px" />
    <Table ref="TableRef" column="systemQueryUserColumn" :query="userApi.exactQueryUser">
      <template #operation="row">
        <a-tooltip title="已邀请" placement="right">
          <CheckOutlined v-if="row.invited" class="green" style="cursor: default;" />
        </a-tooltip>
        <InviteUser v-if="!row.invited" :unit="unit" :row="row" @ok="row.invited = true" />
      </template>
    </Table>
  </Modal>
</template>

<script setup>
import { ref, reactive } from 'vue'
import { message } from 'ant-design-vue'
import { userApi } from '@/api'
import { Modal, Form, Table } from '@/components'
import { queryUserItem } from '../form_items'
import InviteUser from './inviteUser.vue'

const props = defineProps({
  unit: Object,
})
const emits = defineEmits(['ok'])
const FormRef = ref(null)
const TableRef = ref(null)
const formData = reactive({})
const reload = async () => {
  const { userName, loginName, phoneNumber, emailId } = formData
  if (!userName && !loginName && !phoneNumber && !emailId) {
    message.error('请至少填写一个查询条件')
    return
  }
  await TableRef.value.reload(formData)
}
const close = () => {
  FormRef.value?.Form.resetFields()
}
</script>

<style scoped lang="less"></style>
