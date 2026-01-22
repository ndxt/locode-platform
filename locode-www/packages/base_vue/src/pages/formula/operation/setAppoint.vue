<template>
  <Modal :title="`指定（${title[type]}）权限表达式`" :width="400" :after="after" :submit="submit" :close="close">
    <template #icon>
      <a-button class="blue">指定{{ title[type] }}</a-button>
    </template>
    <a-form ref="FormRef" :model="formData" :labelCol="{ span: 4 }">
      <a-form-item v-if="type === 'U'" label="用户" name="value">
        <UserSelect v-model:value="formData.value" mode="multiple" />
      </a-form-item>
      <a-form-item v-else-if="type === 'D'" label="机构" name="value">
        <UnitSelect v-model:value="formData.value" multiple />
      </a-form-item>
      <a-form-item v-else-if="type === 'RO'" label="角色" name="value">
        <RoleSelect v-model:value="formData.value" multiple />
      </a-form-item>
      <a-form-item v-else-if="type === 'XZ'" label="职务" name="value">
        <DictSelect v-model:value="formData.value" mode="multiple" catalogCode="RT" />
      </a-form-item>
    </a-form>
  </Modal>
</template>

<script setup>
import { ref, reactive } from 'vue'
import { Modal, UnitSelect, UserSelect, RoleSelect, DictSelect } from '@/components'

const props = defineProps({
  value: Array,
  type: String,
})
const emits = defineEmits(['ok'])
const FormRef = ref(null)
const title = { U: '用户', D: '机构', RO: '角色', XZ: '职务' }
const formData = reactive({
  value: [],
})
const after = read => {
  read()
  const { value } = props
  if (value) {
    formData.value = [].concat(value)
  }
}
const submit = async () => {
  emits('ok', { value: formData.value, type: props.type })
  return true
}
const close = () => {
  FormRef.value?.resetFields()
}
</script>
