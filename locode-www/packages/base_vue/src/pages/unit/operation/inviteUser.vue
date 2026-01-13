<template>
  <Modal title="邀请用户" :width="1000" :footer="null">
    <template #icon>
      <a-button class="orange">邀请</a-button>
    </template>
    <a-form :model="formData" layout="inline" @finish="search" style="margin-bottom: 10px">
      <a-form-item name="userName" label="姓名">
        <a-input v-model:value="formData.userName" allowClear />
      </a-form-item>
      <a-form-item name="loginName" label="登录名">
        <a-input v-model:value="formData.loginName" allowClear />
      </a-form-item>
      <a-form-item name="phoneNumber" label="手机">
        <a-input v-model:value="formData.phoneNumber" allowClear />
      </a-form-item>
      <a-form-item name="emailId" label="邮箱">
        <a-input v-model:value="formData.emailId" allowClear />
      </a-form-item>
      <a-button class="blue" htmlType="submit">搜索</a-button>
    </a-form>
    <Table ref="TableRef" column="systemUserColumn" :query="userApi.exactQueryUser">
      <template #operation="row">
        <a-popconfirm :title="`邀请用户（${row.userName}）加入租户（${unit.unitName}）？`" @confirm="invite(row)">
          <a-tooltip title="邀请加入" placement="right">
            <UserAddOutlined class="green" />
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
import { Modal, Table } from '@/components'

const props = defineProps({
  unit: Object,
})
const emits = defineEmits(['ok'])
const TableRef = ref(null)
const formData = reactive({})
const search = async () => {
  await TableRef.value.reload(formData)
}
const invite = async ({ userCode }) => {
  const { topUnit, unitCode } = props.unit
  const { code, message: msg } = await orgApi.inviteUser({
    topUnit,
    unitCode,
    userCode,
    applyType: 'T',
  })
  if (code === 0) {
    message.success(msg || '邀请成功')
    emits('ok')
  }
}
</script>

<style scoped lang="less">
.ant-form {

  .ant-input-affix-wrapper,
  .ant-select {
    width: 150px;
  }
}
</style>
