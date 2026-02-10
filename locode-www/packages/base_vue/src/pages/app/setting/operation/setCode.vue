<template>
  <Modal :title="`编辑${title}`" :width="1000" :after="after" :submit="submit" :close="close">
    <template #icon>
      <a-button type="primary" size="small" shape="circle" :disabled="!use" style="margin-left: 10px;">
        <FunctionOutlined style="font-size: 16px;" />
      </a-button>
    </template>
    <MonacoEditor v-model:value="internalValue" :language="language" />
  </Modal>
</template>

<script setup>
import { ref, watch } from 'vue'
import { Modal, MonacoEditor } from '@/components'

const props = defineProps({
  use: Boolean,
  value: String,
  title: String,
  language: String,
})
const emits = defineEmits(['ok'])
const internalValue = ref()
const after = read => {
  read()
  internalValue.value = props.value
}
const submit = () => {
  emits('ok', internalValue.value)
  return true
}
const close = () => {
  internalValue.value = ''
}

// watch(
//   () => Modal.value?.visible,
//   (isOpen) => {
//     if (isOpen && !props.modelValue && props.defaultValue) {
//       emits('update:modelValue', props.defaultValue)
//     }
//   },
// )
</script>

<style scoped lang="less"></style>
