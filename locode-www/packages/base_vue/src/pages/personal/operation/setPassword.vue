<template>
  <Modal :attrs="{ title: '修改密码', width: 400 }" :submit="submit" :close="close">
    <template #icon>
      <a-button class="orange" size="small" style="margin: 0 5px">修改密码</a-button>
    </template>
    <a-form ref="FormRef" :model="formData" :rules="formRule" :disabled="loading" :labelCol="{ span: 6 }">
      <a-form-item label="姓名">{{ userInfo.userName }}</a-form-item>
      <a-form-item label="登录名">{{ userInfo.loginName }}</a-form-item>
      <a-form-item label="旧密码" name="password">
        <a-input-password v-model:value="formData.password" />
      </a-form-item>
      <a-form-item label="新密码" name="newPassword">
        <a-input-password v-model:value="formData.newPassword" />
      </a-form-item>
      <a-form-item label="确认密码" name="password2">
        <a-input-password v-model:value="formData.password2" />
      </a-form-item>
    </a-form>
  </Modal>
</template>

<script setup>
import { ref, reactive, computed, defineEmits } from 'vue'
import { useStore } from 'vuex'
import { message } from 'ant-design-vue'
import { userApi } from '@/api'
import { setSecret, checkRule } from '@/utils'
import { Modal } from '@/components'

const emits = defineEmits(['ok'])
const FormRef = ref(null)
const store = useStore()
const userInfo = computed(() => store.state.userInfo)
const loading = ref(false)
const formData = reactive({})
const formRule = {
  password: [{ required: true, message: '请输入旧密码' }],
  newPassword: [{ required: true, validator: (rule, value) => checkRule('password', value, '新密码') }],
  password2: [{
    required: true,
    validator: (rule, value) => {
      if (!value) return Promise.reject('请输入确认密码')
      const { newPassword } = formData
      if (newPassword !== value) return Promise.reject('密码不一致')
      return Promise.resolve(true)
    },
  }],
}
const submit = async () => {
  await FormRef.value.validateFields()
  loading.value = true
  const { password, newPassword } = formData
  const prefix = window.$AESLogin ? 'aescbc:' : 'encode:'
  const { code } = await userApi.changePassword({
    username: userInfo.value.userCode,
    password: prefix + setSecret(password),
    newPassword: prefix + setSecret(newPassword),
  })
  if (code === 0) {
    message.loading('密码已变更，即将重新登录...', 3, () => {
      store.dispatch('logout')
    })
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