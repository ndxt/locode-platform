<template>
  <template v-if="readonly">
    {{options.find(f => f.ruleId === internalValue)?.ruleName || internalValue}}
  </template>
  <a-select v-else v-bind="$attrs" v-model:value="selectValue" allowClear :options="options" optionFilterProp="label"
    :dropdownMatchSelectWidth="false" :fieldNames="{ value: 'ruleId', label: 'ruleName' }" @change="change" />
</template>

<script setup>
import { ref, computed, defineProps, defineEmits, onMounted, watch } from 'vue'
import { ruleApi } from '@/api'

const props = defineProps({
  modelValue: { type: [String, Array], default: '', required: true },
  disabledOption: { type: Array, default: [] },
  readonly: { type: Boolean, default: false },
})
const emits = defineEmits(['update:modelValue', 'change'])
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
const change = value => emits('change', value)

watch(() => props.modelValue, value => {
  internalValue.value = value
})
onMounted(reload)
</script>

<style scoped lang="less"></style>
