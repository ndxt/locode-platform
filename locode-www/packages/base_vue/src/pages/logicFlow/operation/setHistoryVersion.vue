<template>
  <Modal :title="`${row ? '编辑' : '新建'}版本`" :width="450" :after="after" :submit="submit" :close="close">
    <template #icon>
      <EditOutlined v-if="row" class="blue" />
      <a-button v-else size="small" class="green">新建</a-button>
    </template>
    <Form ref="FormRef" :items="setHistoryVersionItem" :data="formData" :labelCol="{ span: 5 }" />
  </Modal>
</template>

<script setup>
import { ref, reactive } from 'vue'
import { message } from 'ant-design-vue'
import dayjs from 'dayjs'
import { Modal, Form } from '@/components'
import { setHistoryVersionItem } from '../form_items'

const props = defineProps({
  row: Object,
  projectName: { type: String, default: '' },
})
const emits = defineEmits(['ok'])
const FormRef = ref(null)
const formData = reactive({})

const after = (read) => {
  read()
  formData.projectName = props.projectName
  if (props.row) {
    Object.assign(formData, { versionLabel: props.row.versionLabel, noteInfo: props.row.noteInfo })
  } else {
    formData.versionLabel = `v_${dayjs().format('YYYY-MM-DD HH:mm:ss')}`
    formData.noteInfo = ''
  }
}

const submit = async () => {
  await FormRef.value.Form.validateFields()
  const { versionLabel, noteInfo } = formData
  emits('ok', { versionLabel, noteInfo })
  message.success(props.row ? '修改成功' : '版本创建成功')
  return true
}

const close = () => {
  FormRef.value?.Form?.resetFields()
}
</script>

<style scoped lang="less"></style>
