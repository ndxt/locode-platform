<template>
  <template v-if="readonly">
    {{options.find(f => f.userCode === internalValue)?.label || internalValue}}
  </template>
  <a-select v-else v-bind="$attrs" v-model:value="selectValue" allowClear :options="options" optionFilterProp="label"
    :dropdownMatchSelectWidth="false" :fieldNames="{ value: 'userCode' }" @change="change" />
</template>

<script setup>
import { ref, computed, defineProps, defineEmits, onMounted, watch } from 'vue'
import { useStore } from 'vuex'
import { userApi, groupApi } from '@/api'

const props = defineProps({
  modelValue: { type: [String, Array], default: '', required: true },
  disabledOption: { type: Array, default: [] },
  readonly: { type: [Boolean, Object], default: false },
  groupId: { type: String, default: '' },
})
const emits = defineEmits(['update:modelValue', 'change'])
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
  const { groupId, disabledOption } = props
  const params = {
    topUnit: userInfo.value.topUnit,
    pageSize: 999,
  }
  const { code, data: { objList } = {} } = groupId ? await groupApi.list({ ...params, groupId }) : await userApi.list(params)
  if (code === 0) {
    objList.forEach(v => {
      v.label = `${v.userName}（${v.loginName}）`
      v.disabled = disabledOption.includes(v.userCode)
    })
    options.value = objList
  }
}
const change = value => emits('change', value)

watch(() => props.modelValue, value => {
  internalValue.value = value
})
onMounted(reload)
</script>

<style scoped lang="less"></style>
