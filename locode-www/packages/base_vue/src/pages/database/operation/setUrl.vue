<template>
  <Modal title="配置URL" :width="400" :submit="submit" :close="close">
    <template #icon>
      <span class="blue">配置URL</span>
    </template>
    <div class="panel_div">
      <Form ref="FormRef" :items="setUrlItem({ changeType })" :data="formData" :disabled="loading"
        :labelCol="{ span: 4 }" />
    </div>
  </Modal>
</template>

<script setup>
import { ref, reactive } from 'vue'
import { dictApi } from '@/api'
import { Modal, Form } from '@/components'
import { setUrlItem } from '../form_items'

const emit = defineEmits(['ok'])
const FormRef = ref(null)
const loading = ref(false)
const formData = reactive({})
const info = reactive({})
const changeType = async value => {
  loading.value = true
  const { code, data } = await dictApi.getDetail({ catalogCode: value })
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
  await FormRef.value.Form.validateFields()
  const { name, address, port } = formData
  let url = info.pattern
  url = url.replace(/%s/, address)
  url = url.replace(/%s/, port)
  url = url.replace(/%s/, name)
  emit('ok', url)
  return true
}
const close = () => {
  FormRef.value?.Form.resetFields()
  loading.value = false
}
</script>

<style scoped lang="less"></style>
