<template>
  <a-tree-select v-bind="attrs" v-model:value="selectValue" treeDefaultExpandAll :treeData="options"
    treeNodeFilterProp="roleName" :dropdownMatchSelectWidth="false"
    :fieldNames="{ value: 'roleCode', label: 'roleName' }" @select="select" />
</template>

<script setup>
import { ref, computed, onMounted, defineProps, defineEmits, watch } from 'vue'
import { useStore } from 'vuex'
import { powerApi, appApi } from '@/api'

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
  set: value => emits('update:modelValue', value)
})
const options = ref([])
const reload = async () => {
  options.value = []
  const { code, data } = await powerApi.listRole(userInfo.value.topUnit)
  if (code == 0) {
    data.forEach(v => v.disabled = props.disabledOption.includes(v.roleCode))
    options.value = [{
      roleCode: 'GD',
      roleName: '租户角色',
      children: data,
      disabled: true,
    }]
    await reloadAppRole()
  }
}
const reloadAppRole = async () => {
  const { code, data: { objList } = {} } = await appApi.list({
    topUnit: userInfo.value.topUnit,
    pageSize: 999,
  })
  if (code === 0) {
    objList.forEach(v => {
      powerApi.appRole({
        topUnit: userInfo.value.topUnit,
        appId: v.applicationId,
      }).then(res => {
        if (res.code === 0 && res.data.length) {
          res.data.forEach(v1 => v1.disabled = props.disabledOption.includes(v1.roleCode))
          options.value.push({
            roleCode: v.applicationId,
            roleName: v.appName,
            children: res.data,
            disabled: true,
          })
        }
      })
    })
  }
}
const select = value => emits('select', value)

watch(() => props.modelValue, value => {
  internalValue.value = value
})
onMounted(reload)
</script>

<style scoped lang="less"></style>
