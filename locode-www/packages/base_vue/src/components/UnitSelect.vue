<template>
  <a-tree-select v-bind="$attrs" v-model:value="selectValue" allowClear showSearch treeDefaultExpandAll
    :treeData="options" treeNodeFilterProp="unitName" :fieldNames="{ value: 'unitCode', label: 'unitName' }"
    :dropdownStyle="{ minWidth: '300px', maxHeight: '300px', overflow: 'auto' }" @change="change" />
</template>

<script setup>
import { ref, computed, onMounted, watch } from 'vue'
import { useStore } from 'vuex'
import { orgApi } from '@/api'
import { buildTree, disabledSubs } from '@/utils'

const props = defineProps({
  value: { type: [String, Array], default: '', required: true },
  disabledOption: { type: Array, default: [] },
})
const emits = defineEmits(['update:value', 'change'])
const store = useStore()
const topUnit = computed(() => store.getters.userInfo?.topUnit)
const internalValue = ref(props.value)
const selectValue = computed({
  get: () => internalValue.value,
  set: value => emits('update:value', value),
})
const options = ref([])
const reload = async () => {
  const { disabledOption } = props
  options.value = []
  const { code, data: { objList } = {} } = await orgApi.listUnit({
    topUnit: topUnit.value,
    pageSize: -1,
  })
  if (code === 0 && objList && objList?.length) {
    if (disabledOption.length) {
      disabledSubs(objList, {
        pid: disabledOption,
        key: 'unitCode',
        parentKey: 'parentUnit',
        cb: v => !v.disabled && (v.disabled = disabledOption.includes(v.unitCode)),
      })
    }
    options.value = buildTree(objList, {
      key: 'unitCode',
      parentKey: 'parentUnit',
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
const change = v => emits('change', v)

watch(() => props.value, v => {
  internalValue.value = v
})
onMounted(reload)
</script>

<style scoped lang="less"></style>
