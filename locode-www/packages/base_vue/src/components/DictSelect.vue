<template>
  <template v-if="attrs?.readonly">
    {{options.find(f => f.dataCode === internalValue)?.dataValue || internalValue}}
  </template>
  <a-select v-else v-bind="attrs" v-model:value="selectValue" :options="options" optionFilterProp="label"
    :dropdownMatchSelectWidth="false" :fieldNames="{ value: 'dataCode', label: 'dataValue' }" @select="select" />
</template>

<script setup>
import { ref, computed, onMounted, defineProps, defineEmits, watch } from 'vue'
import { useStore } from 'vuex'
import { dictApi } from '@/api'

const props = defineProps({
  attrs: { type: Object, default: {} },
  modelValue: { type: [String, Array], default: '', required: true },
  catalogCode: { type: String, default: '', required: true },
  disabledOption: { type: Array, default: [] },
})
const emits = defineEmits(['update:modelValue', 'select'])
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
  const { code, data } = await dictApi.getDetail({
    topUnit: userInfo.value.topUnit,
    catalogCode,
  })
  if (code === 0) {
    data.forEach(v => v.disabled = disabledOption.includes(v.dataCode))
    options.value = data
  }
}
const select = value => emits('select', value)

watch(() => props.modelValue, value => {
  internalValue.value = value
})
onMounted(reload)
</script>

<style scoped lang="less"></style>
