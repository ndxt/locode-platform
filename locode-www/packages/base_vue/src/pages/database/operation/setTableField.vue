<template>
  <Modal :title="`${useBatch ? '批量' : ''}${row ? '修改' : '新建'}表字段`" :width="500" :after="after" :submit="submit"
    :close="close">
    <template #icon>
      <a-tooltip v-if="useBatch" title="这是一个重构操作" placement="right">
        <div style="width: 75px; padding: 5px 10px;">新建表字段</div>
      </a-tooltip>
      <template v-else>
        <EditOutlined v-if="row" class="blue" />
        <a-button v-else class="green">新建</a-button>
      </template>
    </template>
    <Form ref="FormRef" class="inline_form" :items="row ? setTableFieldItem : addTableFieldItem({ useBatch })"
      :data="formData" :disabled="loading" :labelCol="{ span: 6 }">
      <template #tables>
        <template v-if="useBatch">
          <ul v-if="tables.length">
            <li v-for="v in tables">{{ v.tableName }}（{{ v.tableLabelName }}）</li>
          </ul>
          <div v-else>全部表</div>
        </template>
      </template>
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
  useBatch: Boolean,
  tables: Array,
})
const emits = defineEmits(['ok'])
const FormRef = ref(null)
const userInfo = getCache('userInfo')
const loading = ref(false)
const translateLoading = ref(false)
const formData = reactive({})
const after = read => {
  read()
  const { database, row, useBatch, tables } = props
  const { resourceId, resourceName } = database
  Object.assign(formData, { resourceId, resourceName })
  if (useBatch) {
    Object.assign(formData, {
      filterType: tables.length ? 'select' : 'database',
      tableIds: tables.map(m => m.tableId),
    })
  } else {
    if (row) {
      Object.assign(formData, row)
    }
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
  const { row, metaColumns, useBatch } = props
  const { resourceId: databaseId, filterType, tableIds } = formData
  if (useBatch) {
    await FormRef.value.Form.validateFields()
    loading.value = true
    const { code } = await metaApi.batchTableColumn({
      filter: { databaseId, filterType, tableIds },
      props: formData,
    })
    if (code === 0) {
      message.success('保存成功')
      emits('ok')
      return true
    }
    loading.value = false
  } else {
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
}
const close = () => {
  FormRef.value?.Form.resetFields()
  loading.value = false
}
</script>

<style scoped lang="less">
ul {
  max-height: 300px;
  overflow: hidden auto;
  font-size: 12px;
}
</style>