<template>
  <template v-if="readonly">
    {{options.find(f => f.dataCode === internalValue)?.dataValue || internalValue}}
  </template>
  <a-select v-else v-bind="$attrs" v-model:value="selectValue" allowClear :options="options" optionFilterProp="label"
    :dropdownMatchSelectWidth="false" :fieldNames="{ value: 'dataCode', label: 'dataValue' }" @change="change" />
</template>

<script setup>
import { ref, computed, onMounted, watch } from 'vue'
import { useStore } from 'vuex'
import { dictApi } from '@/api'

const props = defineProps({
  modelValue: { type: [String, Array], default: '', required: true },
  disabledOption: { type: Array, default: [] },
  readonly: { type: Boolean, default: false },
  catalogCode: { type: String, default: '', required: true },
})
const emits = defineEmits(['update:modelValue', 'change'])
const store = useStore()
const userInfo = computed(() => store.state.userInfo)
const internalValue = ref(props.modelValue)
const selectValue = computed({
  get: () => internalValue.value,
  set: value => {
    // internalValue.value = value
    emits('update:modelValue', value)
  },
})
const options = ref([])
const reload = async () => {
  options.value = []
  const { catalogCode, disabledOption } = props
  const catalogCODE = ['UT', 'DT', 'RT', 'ST', 'PR'].includes(catalogCode) ? `${userInfo.value.topUnit}-${catalogCode}` : catalogCode
  const { code, data } = await dictApi.getDetail({
    topUnit: userInfo.value.topUnit,
    catalogCode: catalogCODE,
  })
  if (code === 0) {
    data.forEach(v => v.disabled = disabledOption.includes(v.dataCode))
    options.value = data
  }
}
const change = value => emits('change', value)

watch(() => props.modelValue, value => {
  internalValue.value = value
})
onMounted(reload)
</script>

<style scoped lang="less"></style>
