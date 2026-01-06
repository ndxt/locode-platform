<template>
  <a-select v-bind="attrs" v-model:value="selectValue" :options="options" optionFilterProp="label"
    :dropdownMatchSelectWidth="false" :fieldNames="{ value: 'userCode' }" @select="select" />
</template>

<script setup>
import { ref, computed, onMounted, defineProps, defineEmits, watch } from 'vue'
import { userApi, groupApi } from '@/api'
import { getCache } from '@/utils'

const props = defineProps({
  attrs: { type: Object, default: {} },
  modelValue: { type: [String, Array], default: '', required: true },
  disabledOption: { type: Array, default: [] },
  groupId: { type: String, default: '' },
})
const emits = defineEmits(['update:modelValue', 'select'])
const internalValue = ref(props.modelValue)
const selectValue = computed({
  get: () => internalValue.value,
  set: value => emits('update:modelValue', value)
})
const options = ref([])
const reload = async () => {
  options.value = []
  const { groupId, disabledOption } = props
  const topUnit = getCache('currentUser_lc')?.topUnit ?? ''
  const { code, data: { objList } = {} } = groupId ? await groupApi.list({ topUnit, groupId, pageSize: 999 }) : await userApi.list({ topUnit, pageSize: 999 })
  if (code === 0) {
    objList.forEach(v => {
      v.label = `${v.userName}（${v.loginName}）`
      v.disabled = disabledOption.includes(v.userCode)
    })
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
