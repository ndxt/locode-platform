<template>
  <template v-if="readonly">
    {{options.find(f => f.ruleId === internalValue)?.ruleName || internalValue}}
  </template>
  <a-select v-else v-bind="$attrs" v-model:value="selectValue" allowClear showSearch :options="options"
    optionFilterProp="ruleName" :dropdownMatchSelectWidth="false" :fieldNames="{ value: 'ruleId', label: 'ruleName' }"
    @change="change" />
</template>

<script setup>
import { ref, computed, onMounted, watch } from 'vue'
import { useStore } from 'vuex'
import { ruleApi } from '@/api'

const props = defineProps({
  value: { type: [String, Array], default: '', required: true },
  disabledOption: { type: Array, default: [] },
  readonly: { type: Boolean, default: false },
})
const emits = defineEmits(['update:value', 'change'])
const store = useStore()
const topUnit = computed(() => store.getters.userInfo?.topUnit)
const internalValue = ref(props.value)
const selectValue = computed({
  get: () => internalValue.value,
  set: value => emits('update:value', value)
})
const options = ref([])
const reload = async () => {
  options.value = []
  const { code, data } = await ruleApi.listAll({ topUnit: topUnit.value })
  if (code === 0) {
    data.forEach(v => v.disabled = props.disabledOption.includes(v.ruleId))
    options.value = data
  }
}
const change = (v, o) => emits('change', v, o)

watch(() => props.value, v => {
  internalValue.value = v
})
onMounted(reload)
</script>

<style scoped lang="less"></style>
