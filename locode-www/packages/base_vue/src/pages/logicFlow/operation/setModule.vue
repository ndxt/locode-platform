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
import { moduleApi } from '@/api'
import { Modal, Form } from '@/components'
import { setModuleItem } from '../form_items'

const props = defineProps({
  applicationId: { type: String, default: '' },
  row: Object,
  onSaved: { type: Function, default: null },
})

const FormRef = ref(null)
const ModalRef = ref(null)
const formData = reactive({})

const after = (read) => {
  read()
  if (props.row) {
    Object.assign(formData, { moduleName: props.row.moduleName, requirementDesc: props.row.requirementDesc })
  } else {
    formData.moduleName = ''
    formData.requirementDesc = ''
  }
}

const submit = async () => {
  await FormRef.value.Form.validateFields()
  const { moduleName, requirementDesc } = formData

  if (props.row?.moduleId) {
    const payload = {
      ...props.row,
      moduleName,
      requirementDesc,
    }
    const { code } = await moduleApi.set(payload)
    if (code !== 0) return
    props.onSaved?.({ ...payload })
    message.success('修改成功')
    return true
  }

  if (!props.applicationId) {
    message.warning('缺少应用ID，无法新增模块')
    return
  }

  const payload = {
    applicationId: props.applicationId,
    moduleName,
    requirementDesc,
  }
  const { code, data } = await moduleApi.add(payload)
  if (code !== 0) return
  props.onSaved?.(data || payload)
  message.success('新增成功')
  return true
}

const close = () => {
  FormRef.value?.Form?.resetFields()
}

const open = () => ModalRef.value?.open()

defineExpose({ open })
</script>
