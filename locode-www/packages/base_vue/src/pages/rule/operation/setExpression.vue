<template>
  <Modal title="规则表达式" :width="800" :after="after" :submit="submit"
    :bodyStyle="{ display: 'flex', minHeight: '400px', maxHeight: '600px' }">
    <template #icon>
      <a-textarea v-model:value="row.ruleFormula" readonly :rows="3" style="width: 493px; margin: 0 -5px;" />
    </template>
    <Expression v-model:value="ruleFormula" :params="variable" />
  </Modal>
</template>

<script setup>
import { ref } from 'vue'
import { Modal, Expression } from '@/components'

const props = defineProps({
  row: Object,
  params: Array,
})
const emits = defineEmits(['ok'])
const ruleFormula = ref('')
const variable = ref([])
const after = read => {
  read()
  ruleFormula.value = JSON.parse(JSON.stringify(props.row.ruleFormula))
  variable.value = [{
    key: 'checkValue',
    name: '校验值',
    type: 'checkValue',
    value: '',
  }]
  props.params.forEach(v => {
    if (v.name && v.type) {
      v.value = ''
      variable.value.push(v)
    }
  })
}
const submit = async () => {
  emits('ok', ruleFormula.value)
  return true
}
</script>

<style scoped lang="less">
:deep(.open_span) {
  display: block;
}
</style>
