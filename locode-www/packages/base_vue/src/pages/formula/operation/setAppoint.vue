<template>
  <Modal :title="`指定（${title[type]}）权限表达式`" :width="600" :after="after" :submit="submit" :close="close">
    <template #icon>
      <a-button class="blue">指定{{ title[type] }}</a-button>
    </template>
    <Form ref="FormRef" :items="setAppointItem[type]" :data="formData" :labelCol="{ span: 2 }" />
  </Modal>
</template>

<script setup>
import { ref, reactive } from 'vue'
import { Modal, Form } from '@/components'
import { setAppointItem } from '../form_items'

const props = defineProps({
  value: Array,
  type: String,
})
const emits = defineEmits(['ok'])
const FormRef = ref(null)
const title = { U: '用户', D: '机构', RO: '角色', XZ: '职务' }
const formData = reactive({
  value: [],
})
const after = read => {
  read()
  const { value } = props
  if (value) {
    formData.value = [].concat(value)
  }
}
const submit = async () => {
  emits('ok', { type: props.type, value: formData.value })
  return true
}
const close = () => {
  FormRef.value?.Form.resetFields()
}
</script>
