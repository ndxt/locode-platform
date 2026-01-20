<template>
  <Modal title="重置密码" :width="300" :after="after" :submit="submit" :close="close">
    <template #icon>
      <a-tooltip title="重置密码" placement="right">
        <LockOutlined class="orange" />
      </a-tooltip>
    </template>
    <a-form ref="FormRef" :model="formData" :rules="formRule" :disabled="loading" :labelCol="{ span: 7 }">
      <a-form-item label="姓名">{{ row.userName }}</a-form-item>
      <a-form-item label="登录名">{{ row.loginName }}</a-form-item>
      <a-form-item label="新密码" name="newPassword">
        <a-input v-model:value="formData.newPassword">
          <template #suffix>
            <ReloadOutlined @click="formData.newPassword = getRandomString()" style="font-size: 18px;" />
          </template>
        </a-input>
      </a-form-item>
    </a-form>
  </Modal>
</template>

<script setup>
import { ref, reactive } from 'vue'
import { message } from 'ant-design-vue'
import { userApi } from '@/api'
import { getRandomString, checkRule } from '@/utils'
import { Modal } from '@/components'

const props = defineProps({
  row: Object,
})
const emits = defineEmits(['ok'])
const FormRef = ref(null)
const loading = ref(false)
const formData = reactive({})
const formRule = {
  newPassword: [{ required: true, validator: (rule, value) => checkRule('password', value, '新密码') }],
}
const after = async read => {
  read()
  formData.newPassword = getRandomString()
}
const submit = async () => {
  await FormRef.value.validateFields()
  loading.value = true
  const { code } = await userApi.changeUserPassword({
    userCode: props.row.userCode,
    newPassword: formData.newPassword,
  })
  if (code === 0) {
    message.loading(`密码已变更，请牢记：${formData.newPassword}`, 5)
    emits('ok')
    return true
  }
  loading.value = false
}
const close = () => {
  FormRef.value?.resetFields()
  loading.value = false
}
</script>

<style scoped lang="less"></style>
