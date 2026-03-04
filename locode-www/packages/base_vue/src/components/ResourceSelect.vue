<template>
  <template v-if="readonly">
    {{options.find(f => f.resourceId === internalValue)?.resourceName || internalValue}}
  </template>
  <a-select v-else v-bind="$attrs" v-model:value="selectValue" allowClear :options="options"
    optionFilterProp="resourceName" :dropdownMatchSelectWidth="false"
    :fieldNames="{ value: 'resourceId', label: 'resourceName' }" @change="change" />
</template>

<script setup>
import { ref, computed, onMounted, watch } from 'vue'
import { serviceApi } from '@/api'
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
  set: value => emits('update:value', value)
})
const options = ref([])
const reload = async () => {
  options.value = []
  const { code, data: { objList } = {} } = await serviceApi.list({
    topUnit: userInfo.topUnit,
    pageSize: -1,
  })
  if (code === 0) {
    objList.forEach(v => v.disabled = props.disabledOption.includes(v.resourceId))
    options.value = objList
  }
}
const change = (value, option) => emits('change', value, option)

watch(() => props.value, v => {
  internalValue.value = v
})
onMounted(reload)
</script>

<style scoped lang="less"></style>
