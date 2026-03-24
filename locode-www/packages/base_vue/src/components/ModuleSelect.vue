<template>
  <a-tree-select v-bind="$attrs" v-model:value="selectValue" showSearch treeDefaultExpandAll :treeData="options"
    treeNodeFilterProp="moduleName" :fieldNames="{ value: 'moduleId', label: 'moduleName' }"
    :dropdownStyle="{ minWidth: '300px', maxHeight: '300px', overflow: 'auto' }" @change="change" />
</template>

<script setup>
import { ref, computed, onMounted, watch } from 'vue'
import { moduleApi } from '@/api'
import { buildTree } from '@/utils'

const props = defineProps({
  value: { type: String, default: '', required: true },
  appInfo: { type: Object, default: {}, required: true },
  useAll: { type: Boolean, default: false },
  disabledOption: { type: Array, default: [] },
})
const emits = defineEmits(['update:value', 'change'])
const internalValue = ref(props.value)
const selectValue = computed({
  get: () => internalValue.value,
  set: value => emits('update:value', value),
})
const options = ref([])
const reload = async () => {
  const { appInfo: { applicationId, appName }, useAll, disabledOption } = props
  if (!applicationId) return
  options.value = []
  const { code, data } = await moduleApi.list(applicationId)
  if (code === 0 && data && data?.length) {
    if (disabledOption.length) {
      data.forEach(v => v.disabled = disabledOption.includes(v.moduleId))
      disabledSub(data)
    }
    let temp = []
    if (useAll) {
      temp = data.reduce((array, item) => {
        if (['A', 'C'].includes(item.moduleType)) {
          array.unshift(item)
        } else {
          array.push(item)
        }
        return array
      }, [])
    } else {
      temp = data.filter(f => !['A', 'C'].includes(f.moduleType))
    }
    options.value = [{
      moduleId: applicationId,
      moduleName: appName,
      disabled: disabledOption.includes(applicationId),
      children: buildTree(temp, {
        key: 'moduleId',
        parentKey: 'preModuleId',
      }),
    }]
  }
}
const disabledSub = (data, pid = props.disabledOption) => {
  data.forEach(v => {
    if (pid.includes(v.preModuleId)) {
      v.disabled = true
      disabledSub(data, [v.moduleId])
    }
  })
}
const change = v => emits('change', v)

watch(() => props.value, v => {
  internalValue.value = v
})
watch(() => props.applicationId, () => {
  reload()
})
onMounted(reload)
</script>

<style scoped lang="less"></style>
