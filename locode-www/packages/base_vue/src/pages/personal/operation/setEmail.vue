<template>
  <Modal :attrs="{ title: '修改邮箱', width: 400 }" :submit="submit" :close="close">
    <template #icon>
      <a-tooltip title="修改">
        <EditOutlined class="blue" />
      </a-tooltip>
    </template>
    <a-form ref="FormRef" :model="formData" :rules="formRule" :disabled="loading" :labelCol="{ span: 5 }">
      <a-form-item label="姓名">{{ userInfo.userName }}</a-form-item>
      <a-form-item label="登录名">{{ userInfo.loginName }}</a-form-item>
      <a-form-item label="原邮箱">{{ userInfo.emailId ?? '暂无' }}</a-form-item>
      <a-form-item label="新邮箱" name="emailId">
        <a-input v-model:value="formData.emailId" />
      </a-form-item>
      <a-form-item label="验证码" name="verifyCode">
        <a-input v-model:value="formData.verifyCode">
          <template #suffix>
            <SendVerify verifyType="C" :sendValue="formData.emailId"
              :checkValue="async () => FormRef.validateFields(['emailId'])" />
          </template>
        </a-input>
      </a-form-item>
    </a-form>
  </Modal>
</template>

<script setup>
import { ref, reactive, computed, defineEmits } from 'vue'
import { useStore } from 'vuex'
import { message } from 'ant-design-vue'
import { userApi } from '@/api'
import { checkRule } from '@/utils'
import { Modal, SendVerify } from '@/components'

const emits = defineEmits(['ok'])
const FormRef = ref(null)
const store = useStore()
const userInfo = computed(() => store.state.userInfo)
const loading = ref(false)
const formData = reactive({})
const formRule = {
  emailId: [{ required: true, validator: async (rule, value) => checkRule('email', value, '新邮箱') }],
  verifyCode: [{ required: true, message: '请输入验证码' }],
}
const submit = async () => {
  await FormRef.value.validateFields()
  loading.value = true
  const { emailId, verifyCode } = formData
  const { code } = await userApi.changeEmail({
    userCode: userInfo.value.userCode,
    emailId,
    verifyCode,
    verifyChannel: 'E',
  })
  if (code === 0) {
    message.success('修改成功')
    emits('ok')
    return true
  }
  loading.value = false
}
const close = () => {
  FormRef.value.resetFields()
  loading.value = false
}
</script>

<style scoped lang="less"></style>