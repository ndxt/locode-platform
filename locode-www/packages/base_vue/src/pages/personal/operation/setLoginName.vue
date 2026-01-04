<template>
  <Modal :attrs="{ title: '修改登录名', width: 400 }" :submit="submit" :close="close">
    <template #icon>
      <a-tooltip title="修改">
        <EditOutlined class="blue" />
      </a-tooltip>
    </template>
    <a-form ref="FormRef" :model="formData" :rules="formRules" :disabled="loading" :labelCol="{ span: 6 }">
      <a-form-item label="姓名">{{ userInfo.userName }}</a-form-item>
      <a-form-item label="原登录名">{{ userInfo.loginName }}</a-form-item>
      <a-form-item label="新登录名" name="loginName">
        <a-input v-model:value="formData.loginName" />
      </a-form-item>
      <a-form-item label="发送方式" name="verifyChannel">
        <a-radio-group v-model:value="formData.verifyChannel">
          <a-radio value="P">手机</a-radio>
          <a-radio value="E">邮箱</a-radio>
        </a-radio-group>
      </a-form-item>
      <a-form-item label="验证码" name="verifyCode">
        <a-input v-model:value="formData.verifyCode" placeholder="请输入验证码">
          <template #suffix>
            <SendVerify verifyType="V" :sendValue="formData.verifyChannel"
              :checkValue="async () => FormRef.validateFields(['verifyChannel'])" />
          </template>
        </a-input>
      </a-form-item>
    </a-form>
  </Modal>
</template>

<script setup>
import { ref, reactive, h, computed, defineEmits } from 'vue'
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
const formRules = {
  loginName: [{ required: true, validator: async (rule, value) => checkRule('loginName', value, '新登录名') }],
  verifyChannel: [{ required: true, message: '请选择发送方式' }],
  verifyCode: [{ required: true, message: '请输入验证码' }],
}
const submit = async () => {
  await FormRef.value.validateFields()
  loading.value = true
  const { loginName, verifyChannel, verifyCode } = formData
  const { code } = await userApi.changeLoginName({
    userCode: userInfo.value.userCode,
    loginName,
    verifyChannel,
    verifyCode,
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