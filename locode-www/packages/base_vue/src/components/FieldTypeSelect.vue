<template>
  <template v-if="readonly">
    {{options.find(f => f.value === internalValue)?.label || internalValue}}
  </template>
  <a-select v-else v-bind="$attrs" v-model:value="selectValue" allowClear :options="options" optionFilterProp="label"
    :dropdownMatchSelectWidth="false" @change="change" />
</template>

<script setup>
import { ref, computed, onMounted, watch } from 'vue'

const props = defineProps({
  modelValue: { type: [String, Array], default: '', required: true },
  disabledOption: { type: Array, default: [] },
  readonly: { type: Boolean, default: false },
})
const emits = defineEmits(['update:modelValue', 'change'])
const internalValue = ref(props.modelValue)
const selectValue = computed({
  get: () => internalValue.value,
  set: value => emits('update:modelValue', value),
})
const options = ref([
  { value: 'identity', label: '自增主键' },
  { value: 'object', label: 'JSON对象' },
  { value: 'string', label: '字符串' },
  { value: 'boolean', label: '布尔型' },
  { value: 'bytes', label: '大字段' },
  { value: 'text', label: '大文本' },
  { value: 'integer', label: '整型' },
  { value: 'long', label: '长整型' },
  { value: 'timestamp', label: '时间戳' },
  { value: 'date', label: '日期型' },
  { value: 'datetime', label: '日期时间型' },
  { value: 'float', label: '浮点型' },
  { value: 'double', label: '双精度浮点型' },
  { value: 'file', label: '文件' },
  { value: 'fileId', label: '文件ID' },
  { value: 'money', label: '金额' },
])
const reload = async () => {
  options.value.forEach(v => v.disabled = props.disabledOption.includes(v.value))
}
const change = value => emits('change', value)

watch(() => props.modelValue, value => {
  internalValue.value = value
})
onMounted(reload)
</script>

<style scoped lang="less"></style>
