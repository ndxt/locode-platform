<template>
  <div class="noAuth_bg">
    <Form ref="FormRef" class="register" :items="registerItem" :data="formData" @finish="ok">
      <template #verifyCode>
        <a-input v-model:value="formData.verifyCode" placeholder="验证码">
          <template #suffix>
            <SendVerify verifyType="R" :sendValue="formData.loginCode"
              :checkValue="() => FormRef.Form.validateFields(['loginCode'])" />
          </template>
        </a-input>
      </template>
      <template #agree>
        <a-checkbox v-model:checked="formData.agree">
          <a @click="openAgreement" style="text-decoration: underline">同意用户使用协议</a>
        </a-checkbox>
      </template>
      <template #operation>
        <div class="other">
          <a-button type="primary" htmlType="submit" :disabled="!formData.agree" :loading="loading">确定</a-button>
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
import { registerItem } from './form_items'

const FormRef = ref(null)
const router = useRouter()
const loading = ref(false)
const formData = reactive({})
const ok = async () => {
  loading.value = true
  const { userName, loginName, loginCode, verifyCode, password } = formData
  const prefix = window.$AESLogin ? 'aescbc:' : 'encode:'
  const params = {
    userName,
    loginName,
    verifyCode,
    password: prefix + setSecret(password),
  }
  if (loginCode.includes('@')) {
    params.verifyChannel = 'E'
    params.emailNo = loginCode
  } else {
    params.verifyChannel = 'P'
    params.phoneNumber = loginCode
  }
  const { code } = await personalApi.register(params)
  if (code === 0) {
    message.success('注册成功')
    back()
  }
  loading.value = false
}
const openAgreement = () => {
  window.open('https://cloud.centit.com/locode/api/fileserver/fileserver/download/preview/dd16b35cfc7a406dbae1b842b27fa865?closeAuth=true')
}
const back = () => router.push('/')
</script>

<style scoped lang="less">
.ant-form.register {
  &:before {
    content: '注册';
  }
}
</style>