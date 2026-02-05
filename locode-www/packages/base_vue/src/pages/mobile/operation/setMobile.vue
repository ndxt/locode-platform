<template>
  <Modal :title="`${row ? '修改' : '新建'}版本`" :width="400" :after="after" :submit="submit" :close="close">
    <template #icon>
      <EditOutlined v-if="row" class="blue" />
      <a-button v-else class="green">新建</a-button>
    </template>
    <Form ref="FormRef" :items="setMobileItem({ uploadOk })" :data="formData" :disabled="loading"
      :labelCol="{ span: 5 }" />
  </Modal>
</template>

<script setup>
import { ref, reactive } from 'vue'
import { message } from 'ant-design-vue'
import { mobileApi } from '@/api'
import { Modal, Form, } from '@/components'
import { setMobileItem } from '../form_items'

const props = defineProps({
  row: Object,
})
const emits = defineEmits(['ok'])
const FormRef = ref(null)
const loading = ref(false)
const formData = reactive({
  appType: 'Android',
})
const after = async read => {
  const { row } = props
  if (row) {
    const { code, data } = await mobileApi.get(row.id)
    read()
    if (code === 0) {
      Object.assign(formData, data)
    }
    // list.value = [{ name: res.data.data.fileName }]
  }
  read()
}
const uploadOk = ({ fileId }) => formData.fileId = fileId
const submit = async () => {
  await FormRef.value.Form.validateFields()
  loading.value = true
  const { code } = await (props.row ? mobileApi.set(formData) : mobileApi.add(formData))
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
