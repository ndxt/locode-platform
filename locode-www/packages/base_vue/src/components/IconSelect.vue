<template>
  <a-select v-bind="attrs" v-model:value="selectValue" showSearch @search="search">
    <template #suffixIcon>
      <component v-if="selectValue" class="suffix" :is="selectValue" />
    </template>
    <template #dropdownRender>
      <div v-if="iconData.length > 0" class="icons">
        <component v-for="(v, i) in iconData" :key="i" :is="v" :class="{ on: v === internalValue }"
          @click="select(v)" />
      </div>
    </template>
  </a-select>
</template>

<script setup>
import { ref, computed, defineProps, defineEmits, watch } from 'vue'
import * as Icons from '@ant-design/icons-vue'

const props = defineProps({
  attrs: { type: Object, default: {} },
  modelValue: { type: String, default: '', required: true },
})
const emits = defineEmits(['update:modelValue', 'select'])
const iconSpan = ref([])
Object.keys(Icons).forEach(key => {
  key.indexOf('Outlined') >= 0 && iconSpan.value.push(key)
})
const internalValue = ref(props.modelValue)
const selectValue = computed({
  get: () => internalValue.value,
  set: value => emits('update:modelValue', value)
})
const params = ref('')
const iconData = computed(() => iconSpan.value.filter(f => f.toLowerCase().indexOf(params.value.toLowerCase()) >= 0))
const search = value => params.value = value
const select = value => {
  internalValue.value = value
  emits('select', value)
}

watch(() => props.modelValue, value => {
  internalValue.value = value
})
</script>

<style scoped lang="less">
.suffix {
  font-size: 20px;
  transform: translate(-30px, 0);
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
