<template>
  <Modal :title="`${isEdit ? '修改' : '新建'}流程`" :after="after" :submit="submit" :close="close">
    <template #icon>
      <span class="hidden_trigger" />
    </template>
    <Form ref="FormRef" :items="items" :data="formData" :disabled="loading" :labelCol="{ span: 5 }" />
  </Modal>
</template>

<script setup>
import { ref, reactive, computed } from 'vue'
import { message } from 'ant-design-vue'
import { flowDefineApi } from '@/api'
import { Modal, Form } from '@/components'

const props = defineProps({
  moduleOptions: { type: Array, default: () => [] },
  defaultModuleId: { type: String, default: '' },
  applicationId: { type: String, default: '' },
})
const emits = defineEmits(['ok'])

const FormRef = ref(null)
const loading = ref(false)
const isEdit = ref(false)
const current = ref(null)
const formData = reactive({})

const items = computed(() => {
  const list = [
    { key: 'flowName', label: '流程名称', type: 'Input', validate: true },
    {
      key: 'moduleId',
      label: '业务模块',
      type: 'Select',
      validate: true,
      property: { options: props.moduleOptions, allowClear: true },
    },
    {
      key: 'flowClass',
      label: '流程类型',
      type: 'RadioGroup',
      property: {
        options: [
          { value: 'R', label: '规则流程' },
          { value: 'F', label: '自由流程' },
        ],
      },
    },
    { key: 'flowTag', label: '标签', type: 'Input' },
    { key: 'flowDesc', label: '描述', type: 'Textarea', property: { rows: 3 } },
  ]
  if (isEdit.value) {
    list.unshift({ key: 'flowCode', label: '流程代码', readonly: true })
  }
  return list
})

const open = row => {
  current.value = row || null
  isEdit.value = !!row
}

const after = read => {
  read()
  Object.keys(formData).forEach(key => delete formData[key])
  if (current.value) {
    Object.assign(formData, current.value)
    if (!formData.moduleId) {
      formData.moduleId = props.defaultModuleId
    }
  } else {
    Object.assign(formData, {
      applicationId: props.applicationId,
      moduleId: props.defaultModuleId,
      flowClass: 'R',
      flowTag: '',
      flowDesc: '',
    })
  }
}

const submit = async () => {
  await FormRef.value?.Form.validateFields()
  loading.value = true
  const { code } = await (isEdit.value ? flowDefineApi.set(formData) : flowDefineApi.add(formData))
  if (code === 0) {
    message.success('保存成功')
    emits('ok')
    return true
  }
  loading.value = false
  return false
}

const close = () => {
  FormRef.value?.Form.resetFields()
  loading.value = false
}

defineExpose({
  open,
})
</script>

<style scoped lang="less">
.hidden_trigger {
  display: none;
}
</style>
