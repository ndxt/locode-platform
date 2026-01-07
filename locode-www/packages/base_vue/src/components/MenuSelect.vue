<template>
  <a-tree-select v-bind="attrs" v-model:value="selectValue" showSearch treeDefaultExpandAll :treeData="options"
    treeNodeFilterProp="optName" :dropdownMatchSelectWidth="false" :fieldNames="{ value: 'optId', label: 'optName' }"
    :dropdownStyle="{ minWidth: '300px', maxHeight: '300px', overflow: 'auto' }" @select="select" />
</template>

<script setup>
import { ref, computed, onMounted, defineProps, defineEmits, watch } from 'vue'
import { useStore } from 'vuex'
import { orgApi } from '@/api'

const props = defineProps({
  attrs: { type: Object, default: {} },
  modelValue: { type: String, default: '', required: true },
  disabledOption: { type: Array, default: [] },
})
const emits = defineEmits(['update:modelValue', 'select'])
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
  const { code, data: { objList } = {} } = await orgApi.listUnit({
    topUnit: userInfo.value.topUnit,
    pageSize: 999,
  })
  if (code === 0) {
    objList.forEach(v => v.disabled = props.disabledOption.includes(v.optId))
    options.value = objList
  }
}
const select = value => emits('select', value)

watch(() => props.modelValue, value => {
  internalValue.value = value
})
onMounted(reload)
</script>

<style scoped lang="less"></style>
