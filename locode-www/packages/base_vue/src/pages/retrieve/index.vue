<template>
  <div class="noAuth_bg">
    <Form ref="FormRef" class="retrieve" :items="retrieveItem" :data="formData" @finish="ok">
      <template #verifyCode>
        <a-input v-model:value="formData.verifyCode" placeholder="验证码">
          <template #suffix>
            <SendVerify verifyType="F" :sendValue="formData.loginCode"
              :checkValue="() => FormRef.Form.validateFields(['loginCode'])" />
          </template>
        </a-input>
      </template>
      <template #operation>
        <div class="other">
          <a-button type="primary" htmlType="submit" :loading="loading">确定</a-button>
          <a-button @click="back">返回</a-button>
        </div>
      </template>
    </Form>
  </div>
</template>

<script setup>
import { ref, reactive } from 'vue'
import { useRouter } from 'vue-router'
import { message } from 'ant-design-vue'
import { personalApi } from '@/api'
import { setSecret } from '@/utils'
import { Form, SendVerify } from '@/components'
import { retrieveItem } from './form_items'

const FormRef = ref(null)
const router = useRouter()
const loading = ref(false)
const formData = reactive({})
const ok = async () => {
  loading.value = true
  const { loginCode, verifyCode, newPassword } = formData
  const prefix = window.$AESLogin ? 'aescbc:' : 'encode:'
  const params = {
    userCode: loginCode,
    verifyCode,
    newPassword: prefix + setSecret(newPassword),
  }
  if (loginCode.includes('@')) {
    params.verifyChannel = 'E'
    params.emailNo = loginCode
  } else {
    params.verifyChannel = 'P'
    params.phoneNumber = loginCode
  }
  const { code } = await personalApi.resetPassword(params)
  if (code === 0) {
    message.success('密码已重置')
    back()
  }
}
const back = () => router.push('/')
</script>

<style scoped lang="less">
.ant-form.retrieve {
  &:before {
    content: '找回密码';
  }
}
</style>