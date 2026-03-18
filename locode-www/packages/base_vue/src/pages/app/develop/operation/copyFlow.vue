<template>
  <Modal title="复制流程" :after="after" :submit="submit" :close="close">
    <template #icon>
      <span class="hidden_trigger" />
    </template>
    <Form ref="FormRef" :items="items" :data="formData" :disabled="loading" :labelCol="{ span: 5 }" />
  </Modal>
</template>

<script setup>
import { ref, reactive } from 'vue'
import { message } from 'ant-design-vue'
import { flowDefineApi } from '@/api'
import { Modal, Form } from '@/components'

const emits = defineEmits(['ok'])
const FormRef = ref(null)
const loading = ref(false)
const current = ref(null)
const formData = reactive({})

const items = [
  { key: 'flowCode', label: '源流程代码', readonly: true },
  { key: 'flowName', label: '新流程名称', type: 'Input', validate: true },
]

const open = row => {
  current.value = row || null
}

const after = read => {
  read()
  Object.keys(formData).forEach(key => delete formData[key])
  if (current.value) {
    Object.assign(formData, {
      flowCode: current.value.flowCode,
      version: current.value.version || current.value.flowVersion || 0,
      flowName: `${current.value.flowName || current.value.flowCode}-副本`,
    })
  }
}

const submit = async () => {
  await FormRef.value?.Form.validateFields()
  loading.value = true
  const { code } = await flowDefineApi.copy(formData)
  if (code === 0) {
    message.success('复制成功')
    emits('ok')
    return true
  }
  loading.value = false
  return false
}

const close = () => {
  FormRef.value?.Form.resetFields()
  loading.value = false
}

defineExpose({
  open,
})
</script>

<style scoped lang="less">
.hidden_trigger {
  display: none;
}
</style>
