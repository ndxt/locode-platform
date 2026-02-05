<template>
  <Modal :title="`${row ? '修改' : '新建'}表字段`" :width="500" :after="after" :submit="submit" :close="close">
    <template #icon>
      <template v-if="!batchParams">
        <EditOutlined v-if="row" class="blue" />
        <a-button v-else class="green">新建</a-button>
      </template>
      <a-tooltip v-else title="这是一个重构操作" placement="right">
        <div style="width: 126px; padding: 5px 10px;">新建表字段</div>
      </a-tooltip>
    </template>
    <Form ref="FormRef" class="inline_form" :items="row ? setTableFieldItem : addTableFieldItem" :data="formData"
      :labelCol="{ span: 6 }">
      <template #columnName>
        <a-input v-model:value="formData.columnName">
          <template #suffix>
            <TranslationOutlined v-if="!translateLoading" class="blue" @click="translate" style="font-size: 20px;" />
            <LoadingOutlined v-else class="blue" style="font-size: 20px;" />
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
import { getCache } from '@/utils'
import { Modal, Form } from '@/components'
import { addTableFieldItem, setTableFieldItem } from '../form_items'

const props = defineProps({
  database: Object,
  row: Object,
  metaColumns: Array,
  batchParams: Object,
})
const emits = defineEmits(['ok'])
const FormRef = ref(null)
const userInfo = getCache('userInfo')
const translateLoading = ref(false)
const formData = reactive({})
const after = read => {
  read()
  const { database, row } = props
  const { resourceId, resourceName } = database
  Object.assign(formData, { resourceId, resourceName })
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
  translateLoading.value = true
  const { code, data } = await tableApi.translate({
    topUnit: userInfo.topUnit,
    labelName: fieldLabelName,
  })
  if (code === 0) {
    formData.columnName = data.left
  }
  translateLoading.value = false
  await FormRef.value.Form.validateFields(['columnName'])
}
const submit = async () => {
  const { row, metaColumns } = props
  if (!row) {
    const name = snakeCase(formData.columnName).toUpperCase()
    const item = metaColumns?.find(f => f.columnName === name)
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
