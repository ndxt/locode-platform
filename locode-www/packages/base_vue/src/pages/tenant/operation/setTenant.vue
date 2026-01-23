<template>
  <Modal title="新建租户" :width="400" :submit="submit" :close="close">
    <template #icon>
      <a-button class="green">新建</a-button>
    </template>
    <Form ref="FormRef" :items="setTenantItem({ uploadOk })" :data="formData" :disabled="loading"
      :labelCol="{ span: 5 }" />
  </Modal>
</template>

<script setup>
import { ref, reactive } from 'vue'
import { message } from 'ant-design-vue'
import { tenantApi } from '@/api'
import { Modal, Form } from '@/components'
import { setTenantItem } from '../form_items'

const emits = defineEmits(['ok'])
const FormRef = ref(null)
const loading = ref(false)
const formData = reactive({})
const uploadOk = ({ fileId }) => formData.logoFileId = fileId
const submit = async () => {
  await FormRef.value.Form.validate()
  loading.value = true
  const { code } = await tenantApi.add(formData)
  if (code === 0) {
    message.success('保存成功')
    emits('ok')
    return true
  }
  loading.value = false
}
const close = () => {
  FormRef.value?.Form.resetFields()
  loading.value = false
}
</script>

<style scoped lang="less"></style>
