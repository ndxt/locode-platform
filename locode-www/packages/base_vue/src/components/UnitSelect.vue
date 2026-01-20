<template>
  <a-tree-select v-bind="$attrs" v-model:value="selectValue" allowClear showSearch treeDefaultExpandAll
    :treeData="options" treeNodeFilterProp="unitName" :dropdownMatchSelectWidth="false"
    :fieldNames="{ value: 'unitCode', label: 'unitName' }"
    :dropdownStyle="{ minWidth: '300px', maxHeight: '300px', overflow: 'auto' }" @change="change" />
</template>

<script setup>
import { ref, computed, onMounted, watch } from 'vue'
import { useStore } from 'vuex'
import { orgApi } from '@/api'
import { buildTree } from '@/utils'

const props = defineProps({
  modelValue: { type: [String, Array], default: '', required: true },
  disabledOption: { type: Array, default: [] },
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
  const { code, data: { objList } = {} } = await orgApi.listUnit({
    topUnit: userInfo.value.topUnit,
    pageSize: 999,
  })
  if (code === 0 && objList && objList?.length) {
    options.value = buildTree(objList, {
      key: 'unitCode',
      parentKey: 'parentUnit',
      cb: node => node.disabled = props.disabledOption.includes(node.unitCode),
    })
  }
}
// const loadData = async ({ topUnit, unitCode }) => {
//   const { code, data } = await orgApi.listSubUnit({
//     topUnit,
//     parentUnitCodes: unitCode,
//   })
//   if (code === 0 && data && data.length) {
//     data.forEach(v => v.disabled = props.disabledOption.includes(v.unitCode))
//     const parent = findParent(unitCode)
//     if (parent) {
//       parent.children = data
//     }
//   }
// }
// const findParent = (unitCode, parent = options.value) => {
//   for (const item of parent) {
//     if (unitCode === item.unitCode) {
//       return item
//     } else if (item.children && item.children.length) {
//       findParent(unitCode, item.children)
//     }
//   }
//   return
// }
const change = value => emits('change', value)

watch(() => props.modelValue, value => {
  internalValue.value = value
})
onMounted(reload)
</script>

<style scoped lang="less"></style>
