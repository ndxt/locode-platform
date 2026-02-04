<template>
  <Modal :title="`${row ? '修改' : '新建'}表字段`" :width="700" :after="after" :submit="submit" :close="close">
    <template #icon>
      <EditOutlined v-if="row" class="blue" />
      <a-button v-else class="green">新建</a-button>
    </template>
    <Form ref="FormRef" class="inline_form" :items="row ? setTableFieldItem : addTableFieldItem" :data="formData"
      :labelCol="{ span: 5 }">
      <template #columnName>
        <a-input v-model:value="formData.columnName">
          <template #suffix>
            <TranslationOutlined class="blue" @click="translate" style="font-size: 20px;" />
          </template>
        </a-input>
      </template>
    </Form>
  </Modal>
</template>

<script setup>
import { ref, reactive } from 'vue'
import { message } from 'ant-design-vue'
import { snakeCase } from 'lodash'
import { tableApi } from '@/api'
import { Modal, Form } from '@/components'
import { addTableFieldItem, setTableFieldItem } from '../form_items'

const props = defineProps({
  row: Object,
  mdColumns: Array,
})
const emits = defineEmits(['ok'])
const FormRef = ref(null)
const formData = reactive({})
const after = read => {
  read()
  const { row } = props
  if (row) {
    Object.assign(formData, row)
  }
}
const translate = async () => {
  const { fieldLabelName } = formData
  if (!fieldLabelName) {
    message.error('请输入名称')
    return
  }
  const { code, data } = await tableApi.translate({ labelName: fieldLabelName })
  if (code === 0) {
    formData.columnName = data
  }
  await FormRef.value.Form.validateFields(['columnName'])
}
const submit = async () => {
  const { row, mdColumns } = props
  if (!row) {
    const name = snakeCase(formData.columnName).toLowerCase()
    const item = mdColumns?.find(f => f.columnName === name)
    if (item) {
      message.error(`${name} 已存在`)
      return
    }
  }
  await FormRef.value.Form.validateFields()
  emits('ok', { ...formData })
  return true
}
const close = () => {
  FormRef.value?.Form.resetFields()
}
</script>

<style scoped lang="less"></style>
