<template>
  <template v-if="attrs?.readonly">
    {{options.find(f => f.databaseCode === internalValue)?.databaseName || internalValue}}
  </template>
  <a-select v-else v-bind="attrs" v-model:value="selectValue" :options="options" optionFilterProp="label"
    :dropdownMatchSelectWidth="false" :fieldNames="{ value: 'databaseCode', label: 'databaseName' }" @select="select" />
</template>

<script setup>
import { ref, computed, onMounted, defineProps, defineEmits, watch } from 'vue'
import { useStore } from 'vuex'
import { appApi } from '@/api'

const props = defineProps({
  attrs: { type: Object, default: {} },
  modelValue: { type: [String, Array], default: '', required: true },
  disabledOption: { type: Array, default: [] },
})
const emits = defineEmits(['update:modelValue', 'select'])
const store = useStore()
const userInfo = computed(() => store.state.userInfo)
const internalValue = ref(props.modelValue)
const selectValue = computed({
  get: () => internalValue.value,
  set: value => emits('update:modelValue', value)
})
const options = ref([])
const reload = async () => {
  options.value = []
  const { code, data: { objList } = {} } = await appApi.listPage({ topUnit: userInfo.value.topUnit })
  if (code === 0) {
    objList.forEach(v => v.disabled = props.disabledOption.includes(v.databaseCode))
    options.value = objList
  }
}
const select = (value, option) => emits('select', value, option)

watch(() => props.modelValue, value => {
  internalValue.value = value
})
onMounted(reload)
</script>

<style scoped lang="less"></style>
