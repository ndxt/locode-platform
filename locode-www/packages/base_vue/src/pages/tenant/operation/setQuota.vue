<template>
  <Modal title="设置资源配额" :width="300" :after="after" :submit="submit" :close="close">
    <template #icon>
      <a-button class="orange">资源配额</a-button>
    </template>
    <a-form ref="FormRef" :model="formData" :rules="formRule" :disabled="loading" :labelCol="{ span: 9 }">
      <a-form-item label="应用数量" name="appNumberLimit">
        <a-input-number v-model:value="formData.appNumberLimit" :min="1" />
      </a-form-item>
      <a-form-item label="数据库数量" name="databaseNumberLimit">
        <a-input-number v-model:value="formData.databaseNumberLimit" :min="1" />
      </a-form-item>
      <a-form-item label="用户数量" name="userNumberLimit">
        <a-input-number v-model:value="formData.userNumberLimit" :min="1" />
      </a-form-item>
      <a-form-item label="机构数量" name="unitNumberLimit">
        <a-input-number v-model:value="formData.unitNumberLimit" :min="1" />
      </a-form-item>
      <a-form-item label="数据空间" name="dataSpaceLimit">
        <a-input-number v-model:value="formData.dataSpaceLimit" :min="1" />
      </a-form-item>
      <a-form-item label="文件空间" name="fileSpaceLimit">
        <a-input-number v-model:value="formData.fileSpaceLimit" :min="1" />
      </a-form-item>
    </a-form>
  </Modal>
</template>

<script setup>
import { ref, reactive } from 'vue'
import { message } from 'ant-design-vue'
import { tenantApi } from '@/api'
import { Modal } from '@/components'

const props = defineProps({
  row: Object,
})
const emits = defineEmits(['ok'])
const FormRef = ref(null)
const loading = ref(false)
const formData = reactive({})
const formRule = {
  appNumberLimit: [{ required: true, message: '请设置应用数量上限' }],
  databaseNumberLimit: [{ required: true, message: '请设置数据库数量上限' }],
  userNumberLimit: [{ required: true, message: '请设置用户数量上限' }],
  unitNumberLimit: [{ required: true, message: '请设置机构数量上限' }],
  dataSpaceLimit: [{ required: true, message: '请设置数据空间上限' }],
  fileSpaceLimit: [{ required: true, message: '请设置文件空间上限' }],
}
const after = async read => {
  read()
  const { row } = props
  if (row)
    Object.assign(formData, row)
}
const submit = async () => {
  await FormRef.value.validate()
  loading.value = true
  const { code } = await tenantApi.config(formData)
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
