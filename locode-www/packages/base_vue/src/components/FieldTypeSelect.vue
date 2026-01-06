<template>
  <a-select v-model:value="value" optionFilterProp="label" :mode="mode" :options="options" :showSearch="!disabled"
    :allowClear="!disabled" :placeholder="!disabled ? `请选择${label}` : ''" :disabled="disabled"
    :dropdownMatchSelectWidth="false" @click.stop @change="change" />
</template>

<script setup>
import { ref, watch, computed, defineProps, defineEmits } from 'vue'
import { useStore } from 'vuex'
import { getFieldType } from '../../api/metadata'
import { handleSelectValue } from './utils'

const props = defineProps({
  modelValue: [String, Array],
  mode: String,
  label: {
    type: String,
    default: () => '字段类型',
  },
  disabled: Boolean,
})

const emits = defineEmits(['update:modelValue', 'change'])

const store = useStore()
const userInfo = computed(() => store.state.user.userInfo)
const value = ref()
const options = ref([])
const loadFieldType = async () => {
  options.value = []
  const res = await getFieldType()
  if (res.data.code === 0 && res.data.data) {
    for (const key in res.data.data) {
      options.value.push({
        value: key,
        label: res.data.data[key],
      })
    }
  }
}
const change = val => {
  emits('update:modelValue', val)
  emits('change')
}

watch(
  [() => props.modelValue, () => userInfo.value.topUnit],
  async ([newValue, newTopUnit], [oldValue, oldTopUnit]) => {
    newValue !== oldValue && (value.value = handleSelectValue(newValue, props.mode))
    newTopUnit && newTopUnit !== oldTopUnit && await loadFieldType()
  },
  { immediate: true },
)
</script>

<style scoped lang="less"></style>
