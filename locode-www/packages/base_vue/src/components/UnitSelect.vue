<template>
  <a-tree-select v-bind="attrs" v-model:value="selectValue" showSearch treeDefaultExpandAll :treeData="options"
    :loadData="loadData" treeNodeFilterProp="unitName" :dropdownMatchSelectWidth="false"
    :fieldNames="{ value: 'unitCode', label: 'unitName' }"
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
    objList.forEach(v => {
      v.children = []
      v.disabled = props.disabledOption.includes(v.unitCode)
    })
    options.value = objList
  }
}
const loadData = async ({ topUnit, unitCode }) => {
  const { code, data } = await orgApi.listSubUnit({
    topUnit,
    parentUnitCodes: unitCode,
  })
  if (code === 0 && data) {
    data.forEach(v => v.unitCode = `${unitCode}-${v.unitCode}`) // 不应该这样拼
    data.forEach(v => v.disabled = props.disabledOption.includes(v.unitCode))
    const parent = findParent(unitCode)
    if (parent) {
      parent.children = data
    }
  }
}
const findParent = (unitCode, parent = options.value) => {
  for (const item of parent) {
    if (unitCode === item.unitCode) {
      return item
    } else if (item.children && item.children.length) {
      findParent(unitCode, item.children)
    }
  }
  return
}
const select = value => emits('select', value)

watch(() => props.modelValue, value => {
  internalValue.value = value
})
onMounted(reload)
</script>

<style scoped lang="less"></style>
