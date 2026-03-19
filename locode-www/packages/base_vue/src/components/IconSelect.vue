<template>
  <a-select v-bind="$attrs" v-model:value="selectValue" :open="open" showSearch @search="search"
    @update:open="onDropdownVisibleChange" @dropdownVisibleChange="onDropdownVisibleChange">
    <template #suffixIcon>
      <component v-if="selectValue" class="suffix" :is="selectValue" />
    </template>
    <template #dropdownRender>
      <div v-if="iconData.length" class="icons">
        <component v-for="(v, i) in iconData" :key="i" :is="v" :class="{ on: v === internalValue }"
          @click="select(v)" />
      </div>
    </template>
  </a-select>
</template>

<script setup>
import { ref, computed, watch } from 'vue'
import * as Icons from '@ant-design/icons-vue'

const props = defineProps({
  value: { type: String, default: '', required: true },
})
const emits = defineEmits(['update:value', 'select'])
const iconSpan = ref([])
Object.keys(Icons).forEach(key => {
  key.includes('Outlined') && iconSpan.value.push(key)
})
const open = ref(false)
const internalValue = ref(props.value)
const selectValue = computed({
  get: () => internalValue.value,
  set: value => emits('update:value', value)
})
const params = ref('')
const iconData = computed(() => iconSpan.value.filter(f => f.toLowerCase().includes(params.value.toLowerCase())))
const search = value => params.value = value
const onDropdownVisibleChange = value => open.value = value
const select = value => {
  internalValue.value = value
  open.value = false
  emits('update:value', value)
  emits('select', value)
}

watch(() => props.value, v => {
  internalValue.value = v
})
</script>

<style scoped lang="less">
.suffix {
  font-size: 20px;
}

.icons {
  max-height: 300px;
  overflow: hidden auto;

  .anticon {
    cursor: pointer;
    font-size: 20px;
    padding: 2px;
    border: 2px solid transparent;

    &:hover,
    &.on {
      border-color: #116dff;
    }
  }
}
</style>
