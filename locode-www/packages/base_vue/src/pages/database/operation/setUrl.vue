<template>
  <Modal title="配置URL" :width="400" :submit="submit" :close="close">
    <template #icon>
      <span class="blue">配置URL</span>
    </template>
    <div class="panel_div">
      <a-form ref="FormRef" :model="formData" :rules="formRule" :disabled="loading" :labelCol="{ span: 4 }">
        <a-form-item label="类型" name="sourceType">
          <DictSelect v-model:value="formData.sourceType" catalogCode="DATABASE_TYPE" @change="changeType" />
        </a-form-item>
        <a-form-item label="名称" name="name">
          <a-input v-model:value="formData.name" />
        </a-form-item>
        <a-form-item label="地址" name="address">
          <a-input v-model:value="formData.address" />
        </a-form-item>
        <a-form-item label="端口" name="port">
          <a-input v-model:value="formData.port" />
        </a-form-item>
      </a-form>
    </div>
  </Modal>
</template>

<script setup>
import { ref, reactive } from 'vue'
import { dictApi } from '@/api'
import { Modal, DictSelect } from '@/components'

const emit = defineEmits(['ok'])
const FormRef = ref(null)
const loading = ref(false)
const formData = reactive({})
const formRule = {
  sourceType: [{ required: true, message: '请选择类型' }],
  name: [{ required: true, message: '请输入名称' }],
  address: [{ required: true, message: '请输入地址' }],
  port: [{ required: true, message: '请输入端口' }],
}
const info = reactive({})
const changeType = async value => {
  loading.value = true
  const { code, data } = await dictApi.getDatabaseType(value)
  if (code === 0) {
    Object.assign(info, data.reduce((prev, cur) => {
      prev[cur.dataCode] = cur.dataValue
      return prev
    }, {}))
    formData.port = info.defaultPort
  }
  loading.value = false
}
const submit = async () => {
  await FormRef.value.validate()
  const { name, address, port } = formData
  let url = info.pattern
  url = url.replace(/%s/, address)
  url = url.replace(/%s/, port)
  url = url.replace(/%s/, name)
  emit('ok', url)
  return true
}
const close = () => {
  FormRef.value?.resetFields()
  loading.value = false
}
</script>

<style scoped lang="less"></style>
