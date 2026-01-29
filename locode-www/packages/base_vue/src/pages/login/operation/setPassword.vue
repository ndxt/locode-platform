<template>
  <Modal ref="ModalRef" title="修改密码" :width="300" :after="after" :submit="submit" :close="close">
    <Form ref="FormRef" :items="setPasswordItem" :data="formData" :disabled="loading" :labelCol="{ span: 8 }" />
  </Modal>
</template>

<script setup>
import { ref, reactive } from 'vue'
import { message } from 'ant-design-vue'
import { personalApi } from '@/api'
import { setSecret } from '@/utils'
import { Modal, Form } from '@/components'
import { setPasswordItem } from '../form_items'

const props = defineProps({
  username: String,
})
const ModalRef = ref(null)
const FormRef = ref(null)
const loading = ref(false)
const formData = reactive({})
const after = async read => {
  read()
  formData.username = props.username
}
const submit = async () => {
  await FormRef.value.Form.validateFields()
  loading.value = true
  const { password, newPassword } = formData
  const prefix = window.$AESLogin ? 'aescbc:' : 'encode:'
  const { code } = await personalApi.changePassword({
    ...formData,
    password: prefix + setSecret(password),
    newPassword: prefix + setSecret(newPassword),
  })
  if (code === 0) {
    message.success('密码已重置')
    return true
  }
  loading.value = false
}
const close = () => {
  FormRef.value?.Form.resetFields()
  loading.value = false
}

defineExpose({
  ModalRef,
})
</script>

<style scoped lang="less"></style>