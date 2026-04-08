<template>
  <Modal :title="`${row ? '修改' : '新建'}字典明细`" :width="600" :after="after" :submit="submit" :close="close">
    <template #icon>
      <PlusOutlined v-if="icon" class="green" />
      <EditOutlined v-else-if="row" class="blue" />
      <a-button v-else class="green">新建</a-button>
    </template>
    <Form ref="FormRef" class="inline_form" :items="setDictDetailItem" :data="formData" :labelCol="{ span: 8 }" />
  </Modal>
</template>

<script setup>
import { ref, reactive } from 'vue'
import { Modal, Form } from '@/components'
import { setDictDetailItem } from '../form_items'

const props = defineProps({
  row: Object,
  icon: Boolean,
  dataOrder: Number,
})
const emits = defineEmits(['ok'])
const FormRef = ref(null)
const formData = reactive({
  dataStatus: 'T',
})
const after = read => {
  read()
  const { row, icon, dataOrder } = props
  if (!icon) {
    if (row) {
      Object.assign(formData, row)
    } else {
      formData.dataOrder = dataOrder
    }
  } else {
    formData.parentCode = row.dataCode
  }
}
const submit = async () => {
  await FormRef.value.Form.validateFields()
  emits('ok', { ...formData })
  return true
}
const close = () => {
  FormRef.value?.Form.resetFields()
}
</script>

<style scoped lang="less"></style>
