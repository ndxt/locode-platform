<template>
  <Modal title="新建租户" :width="400" :submit="submit" :close="close">
    <template #icon>
      <a-button class="green">新建</a-button>
    </template>
    <a-form ref="FormRef" :model="formData" :rules="formRule" :disabled="loading" :labelCol="{ span: 5 }">
      <a-form-item name="tenantName" label="名称">
        <a-input v-model:value="formData.tenantName" />
      </a-form-item>
      <a-form-item name="ownUser" label="归属人">
        <UserSelect v-model:value="formData.ownUser" />
      </a-form-item>
      <a-form-item name="tenantDesc" label="描述">
        <a-textarea v-model:value="formData.tenantDesc" :rows="3" />
      </a-form-item>
      <a-form-item name="logoFileId" label="租户Logo">
        <Upload listType="picture-card" applicationId="locode" path="avatar"
          :ok="({ fileId }) => formData.logoFileId = fileId" />
      </a-form-item>
    </a-form>
  </Modal>
</template>

<script setup>
import { ref, reactive } from 'vue'
import { message } from 'ant-design-vue'
import { tenantApi } from '@/api'
import { Modal, UserSelect, Upload } from '@/components'

const emits = defineEmits(['ok'])
const FormRef = ref(null)
const loading = ref(false)
const formData = reactive({})
const formRule = {
  tenantName: [{ required: true, message: '请输入名称' }],
  ownUser: [{ required: true, message: '请选择归属人' }],
}
const submit = async () => {
  await FormRef.value.validate()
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
  FormRef.value?.resetFields()
  loading.value = false
}
</script>

<style scoped lang="less"></style>
