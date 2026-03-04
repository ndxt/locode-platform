<template>
  <Modal title="规则表达式" :width="800" :after="after" :submit="submit"
    :bodyStyle="{ display: 'flex', minHeight: '400px', maxHeight: '600px' }">
    <template #icon>
      <a-textarea :value="value" readonly :rows="3" style="width: 493px; margin: 0 -5px;" />
    </template>
    <Expression v-model:value="formula" :params="variable" />
  </Modal>
</template>

<script setup>
import { ref } from 'vue'
import { Modal, Expression } from '@/components'

const props = defineProps({
  value: { type: String, default: '' },
  params: { type: Array, default: [] },
})
const emits = defineEmits(['ok'])
const formula = ref('')
const variable = ref([])
const after = read => {
  read()
  const { value, params } = props
  formula.value = JSON.stringify(value).replace(/"/g, '')
  if (params && params.length) {
    variable.value = [{
      key: 'checkValue',
      name: '校验值',
      type: 'checkValue',
      value: '',
    }]
    params.forEach(v => {
      if (v.name && v.type) {
        v.value = ''
        variable.value.push(v)
      }
    })
  }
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
