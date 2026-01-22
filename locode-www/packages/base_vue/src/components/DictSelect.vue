<template>
  <template v-if="readonly">
    {{options.find(f => f.dataCode === internalValue)?.dataValue || internalValue}}
  </template>
  <a-select v-else v-bind="$attrs" v-model:value="selectValue" allowClear :options="options" optionFilterProp="label"
    :dropdownMatchSelectWidth="false" :fieldNames="fieldNames" @change="change" />
</template>

<script setup>
import { ref, computed, onMounted, watch } from 'vue'
import { useStore } from 'vuex'
import { dictApi } from '@/api'
import { cloneDeep } from 'lodash'

const props = defineProps({
  value: { type: [String, Array], default: '', required: true },
  disabledOption: { type: Array, default: [] },
  readonly: { type: Boolean, default: false },
  catalogCode: { type: String, default: '', required: true },
})
const emits = defineEmits(['update:value', 'change'])
const store = useStore()
const userInfo = computed(() => store.state.userInfo)
const internalValue = ref(props.value)
const selectValue = computed({
  get: () => internalValue.value,
  set: value => {
    // internalValue.value = v
    emits('update:value', value)
  },
})
const options = ref([])
const fieldNames = ref()
const reload = async () => {
  options.value = []
  const { catalogCode, disabledOption } = props
  if (['DATABASE_CATEGORY', 'DATABASE_TYPE'].includes(catalogCode)) {
    const data = cloneDeep(store.state.config[catalogCode])
    data.forEach(v => v.disabled = disabledOption.includes(v.dataCode))
    options.value = data
  } else {
    fieldNames.value = { value: 'dataCode', label: 'dataValue' }
    const catalog_code = ['UT', 'DT', 'RT', 'ST', 'PR'].includes(catalogCode) ? `${userInfo.value.topUnit}-${catalogCode}` : catalogCode
    const { code, data } = await dictApi.getDetail({
      topUnit: userInfo.value.topUnit,
      catalogCode: catalog_code,
    })
    if (code === 0) {
      data.forEach(v => v.disabled = disabledOption.includes(v.dataCode))
      options.value = data
    }
  }
}
const change = v => emits('change', v)

watch(() => props.value, v => {
  internalValue.value = v
})
onMounted(reload)
</script>

<style scoped lang="less"></style>
