<template>
  <template v-if="readonly">
    {{options.find(f => f.value === internalValue)?.label || internalValue}}
  </template>
  <a-select v-else v-bind="$attrs" v-model:value="selectValue" allowClear showSearch :options="options"
    optionFilterProp="label" :dropdownMatchSelectWidth="false" @change="change" />
</template>

<script setup>
import { ref, computed, onMounted, watch } from 'vue'
import { dictApi } from '@/api'
import { getCache } from '@/utils'

const props = defineProps({
  value: { type: [String, Array], default: '', required: true },
  disabledOption: { type: Array, default: [] },
  readonly: { type: Boolean, default: false },
})
const emits = defineEmits(['update:value', 'change'])
const userInfo = getCache('userInfo')
const internalValue = ref(props.value)
const selectValue = computed({
  get: () => internalValue.value,
  set: value => emits('update:value', value),
})
const options = ref([])
const reload = async () => {
  options.value = []
  const { code, data: { objList } = {} } = await dictApi.list({
    topUnit: userInfo.topUnit,
    pageSize: -1,
  })
  if (code === 0 && objList && objList.length) {
    options.value = objList.map(m => {
      return {
        ...m,
        value: m.catalogCode,
        label: m.catalogName,
        disabled: props.disabledOption.includes(m.catalogCode),
      }
    })
  }
}
const change = v => emits('change', v)

watch(() => props.value, v => {
  internalValue.value = v
})
onMounted(reload)
</script>

<style scoped lang="less"></style>
