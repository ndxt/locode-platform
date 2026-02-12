<template>
  <div v-if="language === 'sql'">
    <a-radio-group v-model:value="type" :options="options" @change="reload" style="margin-bottom: 20px;" />
  </div>
  <MonacoEditor v-model:value="value" :language="language" />
</template>

<script setup>
import { ref, computed } from 'vue'
import { useStore } from 'vuex'
import { MonacoEditor } from '@/components'

const props = defineProps({
  formData: Object,
  language: String,
})
const emits = defineEmits(['ok'])
const store = useStore()
const options = computed(() => store.state.dict.DATABASE_TYPE.map(m => ({ value: m.dataCode, label: m.dataValue })))
const type = ref('MySQL')
const value = ref('')
const reload = async () => {

}
</script>

<style scoped lang="less"></style>
