<template>
  <template v-if="attrs?.readonly">
    {{options.find(f => f.value === internalValue)?.label || internalValue}}
  </template>
  <a-select v-else v-bind="attrs" v-model:value="selectValue" :options="options" optionFilterProp="label"
    :dropdownMatchSelectWidth="false" @select="select" />
</template>

<script setup>
import { ref, computed, onMounted, defineProps, defineEmits, watch } from 'vue'
import { useStore } from 'vuex'
import { dictApi } from '@/api'

const props = defineProps({
  attrs: { type: Object, default: {} },
  modelValue: { type: [String, Array], default: '', required: true },
  disabledOption: { type: Array, default: [] },
})
const emits = defineEmits(['update:modelValue', 'select'])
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
  const { code, data } = await dictApi.getDetail(userInfo.value.topUnit)
  if (code === 0) {
    data.forEach(v => v.disabled = props.disabledOption.includes(v.dataCode))
    options.value = data
  }
}
const select = value => emits('select', value)

watch(() => props.modelValue, value => {
  internalValue.value = value
})
onMounted(reload)
</script>

<style scoped lang="less"></style>
