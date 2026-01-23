<template>
  <Modal title="设置资源配额" :width="300" :after="after" :submit="submit" :close="close">
    <template #icon>
      <a-button class="orange">资源配额</a-button>
    </template>
    <Form ref="FormRef" :items="setQuotaItem" :data="formData" :disabled="loading" :labelCol="{ span: 9 }" />
  </Modal>
</template>

<script setup>
import { ref, reactive } from 'vue'
import { message } from 'ant-design-vue'
import { tenantApi } from '@/api'
import { Modal, Form } from '@/components'
import { setQuotaItem } from '../form_items'

const props = defineProps({
  row: Object,
})
const emits = defineEmits(['ok'])
const FormRef = ref(null)
const loading = ref(false)
const formData = reactive({})
const after = async read => {
  read()
  const { row } = props
  if (row)
    Object.assign(formData, row)
}
const submit = async () => {
  await FormRef.value.Form.validate()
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
  FormRef.value?.Form.resetFields()
  loading.value = false
}
</script>

<style scoped lang="less"></style>
