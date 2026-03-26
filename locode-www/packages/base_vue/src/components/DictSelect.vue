<template>
  <template v-if="readonly">
    {{options.find(f => f.dataCode === internalValue)?.dataValue || internalValue}}
  </template>
  <a-select v-else v-bind="$attrs" v-model:value="selectValue" allowClear showSearch :options="options"
    optionFilterProp="dataValue" :dropdownMatchSelectWidth="false"
    :fieldNames="{ value: 'dataCode', label: 'dataValue' }" @change="change" />
</template>

<script setup>
import { ref, computed, onMounted, watch } from 'vue'
import { useStore } from 'vuex'
import { cloneDeep } from 'lodash'
import { dictApi } from '@/api'
import { getCache } from '@/utils'

const props = defineProps({
  value: { type: [String, Number, Array], default: '', required: true },
  disabledOption: { type: Array, default: [] },
  readonly: { type: Boolean, default: false },
  catalogCode: { type: String, default: '', required: true },
})
const emits = defineEmits(['update:value', 'change'])
const store = useStore()
const userInfo = getCache('userInfo')
const catalog_code = computed(() => ['UT', 'DT', 'RT', 'ST', 'PR', 'relType'].includes(props.catalogCode) ? `${userInfo.topUnit}-${props.catalogCode}` : props.catalogCode)
const storeOptions = computed(() => store.getters.getDict(catalog_code.value))
const internalValue = ref(props.value)
const selectValue = computed({
  get: () => internalValue.value,
  set: value => {
    // internalValue.value = v
    emits('update:value', value)
  },
})
const options = ref([])
const reload = async () => {
  options.value = []
  if (storeOptions.value && storeOptions.value.length) {
    options.value = cloneDeep(storeOptions.value)
  } else {
    const { code, data } = await dictApi.getDetail({
      topUnit: userInfo.topUnit,
      catalogCode: catalog_code.value,
    })
    if (code === 0 && data && data.length) {
      options.value = data
      store.dispatch('setDict', { catalogCode: catalog_code.value, options: data })
    }
  }
  options.value.forEach(v => v.disabled = props.disabledOption.includes(v.dataCode))
  options.value.sort((a, b) => a.dataOrder - b.dataOrder)
}
const change = v => emits('change', v)

watch(() => props.value, v => {
  internalValue.value = v
})
onMounted(reload)
</script>

<style scoped lang="less"></style>
