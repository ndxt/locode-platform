<template>
  <Modal :title="`${row?.moduleId ? '修改' : '新增'}模块`" :width="450" :after="after" :submit="submit" :close="close">
    <template #icon>
      <EditOutlined v-if="row?.moduleId" class="blue" />
      <a-tooltip v-else title="新建模块">
        <PlusOutlined class="green" />
      </a-tooltip>
    </template>
    <Form ref="FormRef" :items="developItems.setModuleItem({ appInfo })" :data="formData" :labelCol="{ span: 5 }" />
  </Modal>
</template>

<script setup>
import { ref, reactive, computed } from 'vue'
import { useStore } from 'vuex'
import { message } from 'ant-design-vue'
import { moduleApi } from '@/api'
import { Modal, Form } from '@/components'
import { developItems } from '../../form_items'

const props = defineProps({
  row: Object,
})
const emits = defineEmits(['ok'])
const FormRef = ref(null)
const store = useStore()
const appInfo = computed(() => store.state.appInfo)
const loading = ref(false)
const formData = reactive({})
const after = async read => {
  const { row } = props
  Object.assign(formData, { applicationId: appInfo.value.applicationId })
  if (row?.moduleId) {
    const { code, data } = await moduleApi.get(row.moduleId)
    read()
    if (code === 0) {
      Object.assign(formData, data)
    }
  } else {
    Object.assign(formData, row)
  }
  read()
}
const submit = async () => {
  await FormRef.value.Form.validateFields()
  loading.value = true
  if (formData.preModuleId === appInfo.value.applicationId) {
    delete formData.preModuleId
  }
  const { code } = await (props.row?.moduleId ? moduleApi.set(formData) : moduleApi.add(formData))
  if (code === 0) {
    message.success('保存成功')
    emits('ok')
    return true
  }
  loading.value = false
}
const close = () => {
  FormRef.value?.Form?.resetFields()
  loading.value = false
}
</script>
