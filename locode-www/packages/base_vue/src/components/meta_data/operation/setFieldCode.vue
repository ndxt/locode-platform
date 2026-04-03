<template>
  <a-radio-group v-model:value="type" :options="options" @change="reload" style="margin-bottom: 20px;" />
  <MonacoEditor v-model:value="value" readOnly :language="language" />
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import { useStore } from 'vuex'
import { tableApi } from '@/api'
import { MonacoEditor } from '@/components'

const props = defineProps({
  formData: Object,
  language: String,
})
const emits = defineEmits(['ok'])
const store = useStore()
const options = computed(() => store.getters.getDict('DATABASE_TYPE').map(m => ({ value: m.dataCode, label: m.dataValue })))
const type = ref('MySQL')
const value = ref('')
const reload = async () => {
  const { code, data } = await tableApi.sql({
    tableId: props.formData.tableId,
    dbtype: type.value,
  })
  if (code === 0) {
    value.value = data
  }
}

onMounted(reload)
</script>

<style scoped lang="less"></style>
