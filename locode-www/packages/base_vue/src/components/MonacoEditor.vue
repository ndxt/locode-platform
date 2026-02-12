<template>
  <div ref="Monaco" class="monaco_editor" :style="style"></div>
  <a-spin v-if="loading"></a-spin>
</template>

<script setup>
import { ref, nextTick, onMounted, onUnmounted, watch } from 'vue'
import loader from '@monaco-editor/loader'

const props = defineProps({
  value: String,
  language: String,
  readOnly: Boolean,
  style: Object,
})
const emits = defineEmits(['update:value'])
const Monaco = ref(null)
const loading = ref(false)
let editor
const init = () => {
  loading.value = true
  const { value, language, readOnly } = props
  loader.init().then(async monaco => {
    editor = monaco.editor.create(Monaco.value, { value, language, readOnly })
    editor.onDidChangeModelContent(() => {
      emits('update:value', editor.getValue())
    })
    editor.onDidBlurEditorText(() => {
      emits('update:value', editor.getValue())
    })
    await nextTick()
    loading.value = false
  })
}

onMounted(init)
onUnmounted(() => {
  editor?.dispose()
})
watch(() => props.value, async value => {
  await nextTick()
  editor && editor.setValue(value)
})
</script>

<style scoped lang="less">
.monaco_editor {
  min-height: 600px;
}
</style>
