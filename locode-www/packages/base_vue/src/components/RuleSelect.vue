<template>
  <template v-if="readonly">
    {{options.find(f => f.ruleId === internalValue)?.ruleName || internalValue}}
  </template>
  <a-select v-else v-bind="$attrs" v-model:value="selectValue" allowClear :options="options" optionFilterProp="label"
    :dropdownMatchSelectWidth="false" :fieldNames="{ value: 'ruleId', label: 'ruleName' }" @change="change" />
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
const userInfo = computed(() => store.state.userInfo)
const internalValue = ref(props.value)
const selectValue = computed({
  get: () => internalValue.value,
  set: value => emits('update:value', value)
})
const options = ref([])
const reload = async () => {
  options.value = []
  const { code, data } = await ruleApi.listAll({ topUnit: userInfo.value.topUnit })
  if (code === 0) {
    data.forEach(v => v.disabled = props.disabledOption.includes(v.ruleId))
    options.value = data
  }
}
const change = v => emits('change', v)

watch(() => props.value, v => {
  internalValue.value = v
})
onMounted(reload)
</script>

<style scoped lang="less"></style>
