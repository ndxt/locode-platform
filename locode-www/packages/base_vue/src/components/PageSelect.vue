<template>
  <template v-if="readonly">
    {{options.find(f => f.applicationId === internalValue)?.appName || internalValue}}
  </template>
  <a-select v-else v-bind="$attrs" v-model:value="selectValue" allowClear showSearch :options="options"
    optionFilterProp="appName" :dropdownMatchSelectWidth="false" :fieldNames="{ value: 'applicationId', label: 'appName' }"
    @change="change" />
</template>

<script setup>
import { ref, computed, onMounted, watch } from 'vue'
import { useStore } from 'vuex'
import { appApi } from '@/api'

const props = defineProps({
  value: { type: [String, Array], default: '', required: true },
  disabledOption: { type: Array, default: [] },
  readonly: { type: Boolean, default: false },
})
const emits = defineEmits(['update:value', 'change'])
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
  const { code, data: { objList } = {} } = await appApi.list({ topUnit: topUnit.value })
  if (code === 0) {
    objList.forEach(v => v.disabled = props.disabledOption.includes(v.applicationId))
    options.value = objList
  }
}
const change = v => emits('change', v)

watch(() => props.value, v => {
  internalValue.value = v
})
onMounted(reload)
</script>
