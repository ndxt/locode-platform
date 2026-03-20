<template>
  <Modal title="复制流程" :width="450" :after="after" :submit="submit" :close="close">
    <template #icon>
      <a-tooltip title="复制">
        <CopyOutlined class="orange" />
      </a-tooltip>
    </template>
    <Form ref="FormRef" :items="developFlowItems.copyFlowItem" :data="formData" :disabled="loading"
      :labelCol="{ span: 5 }" />
  </Modal>
</template>

<script setup>
import { ref, reactive } from 'vue'
import { message } from 'ant-design-vue'
import { flowDefineApi } from '@/api'
import { Modal, Form } from '@/components'
import { developFlowItems } from '../../form_items'

const props = defineProps({
  row: Object,
})
const emits = defineEmits(['ok'])
const FormRef = ref(null)
const loading = ref(false)
const formData = reactive({})
const after = async read => {
  const { row } = props
  if (row) {
    const { code, data } = await flowDefineApi.get(row.flowCode)
    read()
    if (code === 0) {
      Object.assign(formData, data)
      formData.flowName = `${data.flowName}-副本`
    }
  }
  read()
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
}
const close = () => {
  FormRef.value?.Form.resetFields()
  loading.value = false
}
</script>

<style scoped lang="less"></style>
