<template>
  <a-radio-group v-model:value="type" :options="options" @change="reload" style="margin-bottom: 20px;" />
  <MonacoEditor v-model:value="value" readOnly :language="language" />
</template>

<script setup>
import { ref, computed, onMounted, nextTick } from 'vue'
import { useStore } from 'vuex'
import { tableApi, dictApi } from '@/api'
import { MonacoEditor } from '@/components'

const props = defineProps({
  formData: Object,
  language: String,
})
const emits = defineEmits(['ok'])
const store = useStore()
const topUnit = computed(() => store.getters.userInfo?.topUnit)
const databaseType = computed(() => store.getters.getDict('databaseType').map(m => ({ value: m.dataCode, label: m.dataValue })))
const type = ref('MySQL')
const options = ref(databaseType.value)
const value = ref('')
const reload = async () => {
  await nextTick()
  const { code, data } = await tableApi.sql({
    tableId: props.formData.tableId,
    dbtype: type.value,
  })
  if (code === 0 && data) {
    value.value = data
  }
  if (!options.value || !options.value.length) {
    dictApi.getDetail({ topUnit: topUnit.value, catalogCode: 'databaseType' })
      .then(res => {
        options.value = res.data.map(m => ({ value: m.dataCode, label: m.dataValue }))
      })
  }
}

onMounted(reload)
</script>

<style scoped lang="less"></style>
