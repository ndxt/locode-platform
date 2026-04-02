<template>
  <template v-if="readonly">
    {{options.find(f => f.userCode === internalValue)?.label || internalValue}}
  </template>
  <a-select v-else v-bind="$attrs" v-model:value="selectValue" allowClear showSearch :options="options"
    optionFilterProp="label" :dropdownMatchSelectWidth="false" :fieldNames="{ value: 'userCode' }" @change="change" />
</template>

<script setup>
import { ref, computed, onMounted, watch } from 'vue'
import { useStore } from 'vuex'
import { userApi, groupApi } from '@/api'

const props = defineProps({
  value: { type: [String, Array], default: '', required: true },
  disabledOption: { type: Array, default: [] },
  readonly: { type: [Boolean, Object], default: false },
  groupId: { type: String, default: '' },
})
const emits = defineEmits(['update:value', 'change', 'result'])
const store = useStore()
const topUnit = computed(() => store.getters.userInfo?.topUnit)
const internalValue = ref(props.value)
const selectValue = computed({
  get: () => internalValue.value,
  set: value => emits('update:value', value)
})
const options = ref([])
const reload = async () => {
  options.value = []
  const { groupId, disabledOption } = props
  const params = {
    topUnit: topUnit.value,
    pageSize: -1,
  }
  const { code, data: { objList } = {} } = groupId ? await groupApi.list({ ...params, groupId }) : await userApi.list(params)
  if (code === 0) {
    objList.forEach(v => {
      v.label = `${v.userName}（${v.loginName}）`
      v.disabled = disabledOption.includes(v.userCode)
    })
    options.value = objList
    emits('result', objList)
  }
}
const change = v => emits('change', v)

watch(() => props.value, v => {
  internalValue.value = v
})
onMounted(reload)
</script>

<style scoped lang="less"></style>
