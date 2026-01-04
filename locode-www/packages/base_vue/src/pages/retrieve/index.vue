<template>
  <div class="noAuth_bg">
    <a-form ref="FormRef" class="retrieve" :model="formData" :rules="formRule" :disabled="loading" @finish="ok">
      <a-form-item name="loginCode">
        <a-input v-model:value="formData.loginCode" placeholder="手机号/邮箱" />
      </a-form-item>
      <a-form-item name="verifyCode">
        <a-input v-model:value="formData.verifyCode" placeholder="验证码">
          <template #suffix>
            <SendVerify verifyType="F" :sendValue="formData.loginCode"
              :checkValue="() => FormRef.validateFields(['loginCode'])" />
          </template>
        </a-input>
      </a-form-item>
      <a-form-item name="password">
        <a-input-password v-model:value="formData.password" placeholder="新密码" />
      </a-form-item>
      <a-form-item name="password2">
        <a-input-password v-model:value="formData.password2" placeholder="确认密码" />
      </a-form-item>
      <div class="other">
        <a-button type="primary" htmlType="submit">确定</a-button>
        <a-button @click="back">返回</a-button>
      </div>
      <a-spin v-if="loading" />
    </a-form>
  </div>
</template>

<script setup>
import { ref, reactive } from 'vue'
import { useRouter } from 'vue-router'
import { message } from 'ant-design-vue'
import { userApi } from '@/api'
import { setSecret, checkRule } from '@/utils'
import { SendVerify } from '@/components'

const FormRef = ref(null)
const router = useRouter()
const loading = ref(false)
const formData = reactive({})
const formRule = {
  loginCode: [{ required: true, message: '请输入手机号/邮箱' }],
  verifyCode: [{ required: true, message: '请输入验证码' }],
  password: [{ required: true, validator: (rule, value) => checkRule('password', value) }],
  password2: [{
    required: true,
    validator: (rule, value) => {
      if (!value) return Promise.reject('请输入确认密码')
      if (formData.password !== value) return Promise.reject('密码不一致')
      return Promise.resolve(true)
    },
  }],
}
const ok = async () => {
  loading.value = true
  const { loginCode, verifyCode, password } = form
  const prefix = window.$AESLogin ? 'aescbc:' : 'encode:'
  const params = {
    userCode: loginCode,
    verifyCode,
    password: prefix + setSecret(password),
  }
  if (loginCode.indexOf('@') !== -1) {
    params.verifyChannel = 'E'
    params.emailNo = loginCode
  } else {
    params.verifyChannel = 'P'
    params.phoneNumber = loginCode
  }
  const { code } = await userApi.resetPassword(params)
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