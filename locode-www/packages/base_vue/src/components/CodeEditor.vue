<template>
  <Modal title="编辑数据" :width="800" :footer="null">
    <template #icon>
      <a-textarea readonly :value="selectValue" :rows="3" :style="style" />
    </template>
    <Codemirror border v-model:value="selectValue" :options="options" :height='400' @change="change" />
  </Modal>
</template>

<script setup>
import { ref, computed, watch } from 'vue'
import Codemirror from 'codemirror-editor-vue3'
import 'codemirror/lib/codemirror.css'
import 'codemirror/mode/javascript/javascript.js'
import 'codemirror/addon/selection/active-line'
import 'codemirror/theme/idea.css'
import { Modal } from '@/components'

const props = defineProps({
  value: { type: String, default: '' },
  style: Object,
})
const emits = defineEmits(['update:value', 'change'])
const internalValue = ref(props.value)
const selectValue = computed({
  get: () => internalValue.value,
  set: value => emits('update:value', value)
})
const options = {
  mode: 'text/javascript',
  theme: 'idea',
  lineNumbers: true,
  smartIndent: true,
  indentUnit: 2,
  foldGutter: true,
  styleActiveLine: true,
  lineWrapping: true,
}
const change = v => emits('change', v)

watch(() => props.value, v => {
  internalValue.value = v
})
</script>

<style scoped lang="less"></style>