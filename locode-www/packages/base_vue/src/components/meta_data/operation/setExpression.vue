<template>
  <Modal title="生成表达式" :width="800" :after="after" :submit="submit"
    :bodyStyle="{ display: 'flex', minHeight: '400px', maxHeight: '600px' }">
    <template #icon>
      <a-textarea :value="value" readonly :rows="3" style="width: 255px; margin: 0 -5px;" />
    </template>
    <Expression v-model:value="formula" />
  </Modal>
</template>

<script setup>
import { ref } from 'vue'
import { Modal, Expression } from '@/components'

const props = defineProps({
  value: { type: String, default: '' },
})
const emits = defineEmits(['ok'])
const formula = ref('')
const after = read => {
  read()
  formula.value = props.value || '' //JSON.stringify(props.value).replace(/"/g, '')
}
const submit = async () => {
  emits('ok', formula.value)
  return true
}
</script>

<style scoped lang="less">
:deep(.open_span) {
  display: block;
}
</style>
