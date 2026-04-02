<template>
  <a-tree-select v-bind="$attrs" v-model:value="selectValue" allowClear showSearch treeDefaultExpandAll
    :treeData="options" treeNodeFilterProp="roleName" :dropdownMatchSelectWidth="false"
    :fieldNames="{ value: 'roleCode', label: 'roleName' }" @change="change" />
</template>

<script setup>
import { ref, computed, onMounted, watch } from 'vue'
import { useStore } from 'vuex'
import { powerApi, appApi } from '@/api'
import { getCache } from '@/utils'

const props = defineProps({
  value: { type: [String, Array], default: '', required: true },
  disabledOption: { type: Array, default: [] },
})
const emits = defineEmits(['update:value', 'change'])
const store = useStore()
const userInfo = getCache('userInfo')
const { DEFAULT_ROLE } = store.state.config
const internalValue = ref(props.value)
const selectValue = computed({
  get: () => internalValue.value,
  set: value => emits('update:value', value)
})
const options = ref([])
const reload = async () => {
  options.value = []
  const children = [...DEFAULT_ROLE]
  const { code, data } = await powerApi.listRole({
    topUnit: userInfo.topUnit,
  })
  if (code == 0 && data && data.length) {
    children.push(...data)
  }
  children.forEach(v => v.disabled = props.disabledOption.includes(v.roleCode))
  options.value = [{
    roleCode: 'GD',
    roleName: '租户角色',
    disabled: true,
    children,
  }]
  // await reloadAppRole()
}
// const reloadAppRole = async () => {
//   const { code, data: { objList } = {} } = await appApi.list({
//     topUnit: userInfo.topUnit,
//     pageSize: -1,
//   })
//   if (code === 0) {
//     objList.forEach(v => {
//       const { applicationId, appName } = v
//       powerApi.listAppRole({
//         topUnit: userInfo.topUnit,
//         applicationId,
//       }).then(({ code, data }) => {
//         if (code === 0 && data && data.length) {
//           data.forEach(v => v.disabled = props.disabledOption.includes(v.roleCode))
//           options.value.push({
//             roleCode: applicationId,
//             roleName: appName,
//             disabled: true,
//             children: data,
//           })
//         }
//       })
//     })
//   }
// }
const change = v => emits('change', v)

watch(() => props.value, v => {
  internalValue.value = v
})
onMounted(reload)
</script>

<style scoped lang="less"></style>
