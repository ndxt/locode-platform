<template>
  <a-tree-select v-bind="$attrs" v-model:value="selectValue" allowClear showSearch treeDefaultExpandAll
    :treeData="options" :dropdownStyle="{ maxHeight: '300px', overflow: 'auto' }" @change="change" />
</template>

<script setup>
import { ref, computed, watch } from 'vue'

const props = defineProps({
  value: { type: [String, Array], default: '', required: true },
  options: { type: Array, default: () => [] },
  disabledOption: { type: Array, default: [] },
})
const emits = defineEmits(['update:value', 'change'])
const internalValue = ref(props.value)
const selectValue = computed({
  get: () => internalValue.value,
  set: value => emits('update:value', value),
})
const change = v => emits('change', v)

watch(() => props.value, v => {
  internalValue.value = v
})
</script>

<style scoped lang="less"></style>
