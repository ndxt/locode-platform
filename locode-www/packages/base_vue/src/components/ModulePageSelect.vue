<template>
  <a-tree-select
    v-bind="$attrs"
    v-model:value="selectValue"
    allowClear
    showSearch
    :treeData="options"
    :loadData="loadPages"
    treeNodeFilterProp="title"
    :dropdownStyle="{ minWidth: '320px', maxHeight: '320px', overflow: 'auto' }"
    placeholder="请选择入口页面"
    @change="change"
  />
</template>

<script setup>
import { ref, computed, onMounted, watch } from 'vue'
import { moduleApi, pageApi } from '@/api'
import { buildTree } from '@/utils'

const props = defineProps({
  value: { type: String, default: '' },
  appInfo: { type: Object, default: () => ({}) },
})
const emits = defineEmits(['update:value', 'change'])
const internalValue = ref(props.value)
const options = ref([])
const loadedModuleIds = ref([])

const selectValue = computed({
  get: () => internalValue.value,
  set: value => emits('update:value', value || ''),
})

const toModuleNode = item => ({
  ...item,
  value: `module:${item.moduleId}`,
  title: item.moduleName,
  selectable: false,
  isLeaf: false,
  children: item.children?.map(toModuleNode),
})

const reload = async () => {
  const { applicationId, appName } = props.appInfo || {}
  if (!applicationId) return
  options.value = []
  loadedModuleIds.value = []
  const { code, data } = await moduleApi.list(applicationId)
  if (code !== 0) return
  options.value = [
    {
      moduleId: applicationId,
      value: `module:${applicationId}`,
      title: appName || '应用',
      selectable: false,
      isLeaf: false,
      children: buildTree(data || [], {
        key: 'moduleId',
        parentKey: 'preModuleId',
      }).map(toModuleNode),
    },
  ]
}

const loadPages = async treeNode => {
  const moduleId = treeNode.dataRef?.moduleId
  if (!moduleId || loadedModuleIds.value.includes(moduleId)) return
  loadedModuleIds.value.push(moduleId)

  const { code, data: { objList = [] } = {} } = await pageApi.query({
    moduleId,
    pageNo: 1,
    pageSize: 20,
    sort: '',
    order: '',
  })
  if (code !== 0) return
  treeNode.dataRef.children = [
    ...(treeNode.dataRef.children || []),
    ...objList.map(page => ({
      value: page.pageId,
      title: page.pageName,
      isLeaf: true,
    })),
  ]
  options.value = [...options.value]
}

const change = v => emits('change', v || '')

watch(() => props.value, v => {
  internalValue.value = v
})
watch(() => props.appInfo?.applicationId, reload)
onMounted(reload)
</script>
