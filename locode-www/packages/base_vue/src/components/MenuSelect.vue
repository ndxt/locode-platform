<template>
  <a-tree-select v-bind="$attrs" v-model:value="selectValue" allowClear showSearch treeDefaultExpandAll
    :treeData="options" treeNodeFilterProp="optName" :dropdownMatchSelectWidth="false"
    :fieldNames="{ value: 'optId', label: 'optName' }"
    :dropdownStyle="{ minWidth: '300px', maxHeight: '300px', overflow: 'auto' }" @change="change" />
</template>

<script setup>
import { ref, computed, onMounted, watch } from 'vue'
import { useStore } from 'vuex'
import { orgApi } from '@/api'

const props = defineProps({
  modelValue: { type: [String, Array], default: '', required: true },
  disabledOption: { type: Array, default: [] },
  topOptId: { type: String, default: '' },
})
const emits = defineEmits(['update:modelValue', 'change'])
const store = useStore()
const userInfo = computed(() => store.state.userInfo)
const internalValue = ref(props.modelValue)
const selectValue = computed({
  get: () => internalValue.value,
  set: value => emits('update:modelValue', value),
})
const options = ref([])
const reload = async () => {
  options.value = []
  const { disabledOption, topOptId } = props
  const { code, data: { objList } = {} } = await orgApi.listUnit({
    topUnit: userInfo.value.topUnit,
    pageSize: 999,
  })
  if (code === 0) {
    objList.forEach(v => v.disabled = disabledOption.includes(v.optId))
    options.value = objList
    if (topOptId) {
      options.value = options.value.filter(f => topOptId === f.topOptId)
    }
  }
}
const change = value => emits('change', value)

watch(() => props.modelValue, value => {
  internalValue.value = value
})
onMounted(reload)
</script>

<style scoped lang="less"></style>
