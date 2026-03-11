<template>
  <Modal ref="ModalRef" :title="`${row ? '编辑' : '新增'}模块`" :width="450" :after="after" :submit="submit" :close="close">
    <template #icon>
      <EditOutlined v-if="row" class="blue" />
      <a-tooltip v-else title="新建项目模块">
        <PlusOutlined class="green" />
      </a-tooltip>
    </template>
    <Form ref="FormRef" :items="setModuleItem" :data="formData" :labelCol="{ span: 5 }" />
  </Modal>
</template>

<script setup>
import { ref, reactive } from 'vue'
import { message } from 'ant-design-vue'
import { Modal, Form } from '@/components'
import { setModuleItem } from '../form_items'

const props = defineProps({
  row: Object,
})
const emits = defineEmits(['ok'])
const FormRef = ref(null)
const ModalRef = ref(null)
const formData = reactive({})

const after = (read) => {
  read()
  if (props.row) {
    Object.assign(formData, { moduleName: props.row.moduleName, moduleDesc: props.row.moduleDesc })
  } else {
    formData.moduleName = ''
    formData.moduleDesc = ''
  }
}

const submit = async () => {
  await FormRef.value.Form.validateFields()
  const { moduleName, moduleDesc } = formData
  emits('ok', { moduleName, moduleDesc })
  message.success(props.row ? '修改成功' : '新增成功')
  return true
}

const close = () => {
  FormRef.value?.Form?.resetFields()
}

const open = () => ModalRef.value?.open()

defineExpose({ open })
</script>
