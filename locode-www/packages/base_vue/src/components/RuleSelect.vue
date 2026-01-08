<template>
  <template v-if="attrs?.readonly">
    {{options.find(f => f.ruleId === internalValue)?.ruleName || internalValue}}
  </template>
  <a-select v-else v-bind="attrs" v-model:value="selectValue" :options="options" optionFilterProp="label"
    :dropdownMatchSelectWidth="false" :fieldNames="{ value: 'ruleId', label: 'ruleName' }" @select="select" />
</template>

<script setup>
import { ref, computed, onMounted, defineProps, defineEmits, watch } from 'vue'
import { ruleApi } from '@/api'

const props = defineProps({
  attrs: { type: Object, default: {} },
  modelValue: { type: [String, Array], default: '', required: true },
  disabledOption: { type: Array, default: [] },
})
const emits = defineEmits(['update:modelValue', 'select'])
const internalValue = ref(props.modelValue)
const selectValue = computed({
  get: () => internalValue.value,
  set: value => emits('update:modelValue', value)
})
const options = ref([])
const reload = async () => {
  options.value = []
  const { code, data: { objList } = {} } = await ruleApi.list({ pageSize: 999 })
  if (code === 0) {
    objList.forEach(v => v.disabled = props.disabledOption.includes(v.ruleId))
    options.value = objList
  }
}
const select = value => emits('select', value)

watch(() => props.modelValue, value => {
  internalValue.value = value
})
onMounted(reload)
</script>

<style scoped lang="less"></style>
