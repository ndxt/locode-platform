<template>
  <div :id="id" ref="container" class="monaco_editor" :style="style"></div>
  <a-spin v-if="loading"></a-spin>
</template>

<script setup>
import { ref, computed, nextTick, onMounted, onUnmounted, watch } from 'vue'
import { useStore } from 'vuex'
import * as monaco from 'monaco-editor'
import editorWorker from 'monaco-editor/esm/vs/editor/editor.worker?worker'
import jsonWorker from 'monaco-editor/esm/vs/language/json/json.worker?worker'
import cssWorker from 'monaco-editor/esm/vs/language/css/css.worker?worker'
import htmlWorker from 'monaco-editor/esm/vs/language/html/html.worker?worker'
import tsWorker from 'monaco-editor/esm/vs/language/typescript/ts.worker?worker'

self.MonacoEnvironment = {
  getWorker(_, label) {
    if (label === 'json') return new jsonWorker()
    if (label === 'css' || label === 'scss' || label === 'less') return new cssWorker()
    if (label === 'html' || label === 'handlebars' || label === 'razor') return new htmlWorker()
    if (label === 'typescript' || label === 'javascript') return new tsWorker()
    return new editorWorker()
  }
}

const props = defineProps({
  id: { type: String, default: () => 'monaco-editor' },
  value: String,
  language: String,
  readOnly: Boolean,
  style: Object,
})
const emits = defineEmits(['update:value'])
const store = useStore()
const useDark = computed(() => store.getters.useDark)
const getTheme = () => (useDark.value ? 'vs-dark' : 'vs')
const loading = ref(false)
const container = ref(null)
let editor
const isVisible = () => {
  if (!container.value) return false
  const rect = container.value.getBoundingClientRect()
  const style = window.getComputedStyle(container.value)
  return rect.width > 0 && rect.height > 0 && style.display !== 'none' && style.visibility !== 'hidden'
}
const layoutEditor = () => {
  if (editor && isVisible()) {
    editor.layout()
  }
}
const init = async () => {
  loading.value = true
  const { id, value, language, readOnly } = props
  editor = monaco.editor.create(document.getElementById(id), {
    value,
    language,
    readOnly,
    theme: getTheme(),
    automaticLayout: false,
  })
  editor.onDidChangeModelContent(() => {
    emits('update:value', editor.getValue())
  })
  editor.onDidBlurEditorText(() => {
    emits('update:value', editor.getValue())
  })
  await nextTick()
  layoutEditor()
  loading.value = false
}

let observer
onMounted(() => {
  init()
  observer = new MutationObserver(() => {
    layoutEditor()
  })
  if (container.value) {
    observer.observe(container.value, { attributes: true, attributeFilter: ['style', 'class'] })
    if (container.value.parentElement) {
      observer.observe(container.value.parentElement, { attributes: true, attributeFilter: ['style', 'class'] })
    }
  }
  window.addEventListener('resize', layoutEditor)
})
onUnmounted(() => {
  editor?.dispose()
  observer?.disconnect()
  window.removeEventListener('resize', layoutEditor)
})
watch(() => props.value, value => {
  if (editor && value !== editor.getValue()) {
    editor.setValue(value)
  }
  layoutEditor()
})
watch(useDark, () => {
  monaco.editor.setTheme(getTheme())
  layoutEditor()
})
</script>

<style scoped lang="less">
.monaco_editor {
  min-height: 600px;
}
</style>
