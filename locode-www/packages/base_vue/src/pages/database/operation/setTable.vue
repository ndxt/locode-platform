<template>
  <Modal :title="`${row ? '重构' : '新建'}表`" wrapClassName="full-modal" :after="after" :submit="submit" :close="close">
    <template #icon>
      <a-tooltip v-if="row" title="重构" placement="left">
        <FileSyncOutlined class="pink" />
      </a-tooltip>
      <a-button v-else class="green">新建</a-button>
    </template>
    <div class="panel_div">
      <div class="left">
        <Form ref="FormRef" :items="setTableItem" :data="formData" :disabled="loading" :labelCol="{ span: 4 }">
          <template #tableName>
            <a-input v-model:value="formData.tableName">
              <template #suffix>
                <TranslationOutlined v-if="!translateLoading" class="blue" @click="translate"
                  style="font-size: 20px;" />
                <LoadingOutlined v-else class="blue" style="font-size: 20px;" />
              </template>
            </a-input>
          </template>
        </Form>
      </div>
      <div class="right">
        <div class="title">
          <SetTableField :database="database" :metaColumns="formData.metaColumns" @ok="setField" />
        </div>
        <Table ref="TableRef" column="resourceTableFieldColumn" :data="formData.metaColumns">
          <template #fieldType="row">
            <DictSelect v-model:value="row.fieldType" readonly catalogCode="FIELD_TYPE" />
          </template>
          <template #mandatory="row">
            <CheckOutlined v-if="row.mandatory" class="mark_check" />
          </template>
          <template #primaryKey="row">
            <CheckOutlined v-if="row.primaryKey" class="mark_check" />
          </template>
          <template #operation="row">
            <SetTableField :database="database" :row="row" @ok="data => setField(data, row)" />
            <!-- <SetMetadataFieldOperation isEdit :row="record" @ok="data => updateFields(record.index, data)" /> -->
            <a-popconfirm :title="`删除表字段（${row.fieldLabelName}）？`" @confirm="removeField(row)" placement="topRight">
              <DeleteOutlined class="red" />
            </a-popconfirm>
          </template>
        </Table>
      </div>
    </div>
  </Modal>
</template>

<script setup>
import { ref, reactive, nextTick } from 'vue'
import { message } from 'ant-design-vue'
import { snakeCase } from 'lodash'
import { tableApi } from '@/api'
import { getCache } from '@/utils'
import { Modal, Form, Table, DictSelect } from '@/components'
import { setTableItem } from '../form_items'
import SetTableField from './setTableField.vue'

const props = defineProps({
  database: Object,
  row: Object,
})
const emits = defineEmits(['ok'])
const FormRef = ref(null)
const TableRef = ref(null)
const userInfo = getCache('userInfo')
const loading = ref(false)
const translateLoading = ref(false)
const formData = reactive({
  metaColumns: [],
})
const after = async read => {
  const { database, row } = props
  const { resourceId, resourceName } = database
  Object.assign(formData, { resourceId, resourceName })
  if (row) {
    const { code, data } = await tableApi.get(row.tableId)
    read()
    if (code === 0) {
      Object.assign(formData, data)
      reloadField()
    }
  }
  read()
}
const translate = async () => {
  const { tableLabelName } = formData
  if (!tableLabelName) {
    message.error('请输入名称')
    return
  }
  translateLoading.value = true
  const { code, data } = await tableApi.translate({
    topUnit: userInfo.topUnit,
    labelName: tableLabelName,
  })
  if (code === 0) {
    formData.tableName = data.left
  }
  translateLoading.value = false
  await FormRef.value.Form.validateFields(['tableName'])
}
const reloadField = async () => {
  const { metaColumns } = formData
  metaColumns.forEach(v => v.columnName = snakeCase(v.columnName).toUpperCase())
  metaColumns.sort((a, b) => a.columnOrder - b.columnOrder)
  await nextTick()
  TableRef.value.reload()
}
const setField = async (data, { columnName } = {}) => {
  const { metaColumns } = formData
  if (columnName) {
    const item = metaColumns.find(f => f.columnName === columnName)
    if (item) {
      Object.assign(item, data)
    }
  } else {
    metaColumns.push(data)
  }
  reloadField()
}
const removeField = async ({ columnName }) => {
  const { metaColumns } = formData
  metaColumns.splice(metaColumns.indexOf(metaColumns.find(f => f.columnName === columnName)), 1)
  reloadField()
}
const submit = async () => {
  await FormRef.value.Form.validateFields()
  loading.value = true
  formData.metadataJson = formData.metaColumns
  delete formData.metaColumns
  const { code } = await (props.row ? tableApi.set(formData) : tableApi.add(formData))
  if (code === 0) {
    message.success('保存成功')
    emits('ok')
    return true
  }
  loading.value = false
}
const close = () => {
  FormRef.value?.Form.resetFields()
  formData.metaColumns = []
  loading.value = false
}
</script>

<style scoped lang="less">
.panel_div {
  flex: auto;
  display: flex;
  overflow: hidden;

  .title {
    margin-bottom: 10px;
  }

  .left {
    width: 400px;
    flex: none;
    padding-right: 10px;
    overflow: hidden auto;
  }

  .right {
    flex: auto;
    display: flex;
    flex-direction: column;
    padding-left: 10px;
    overflow: hidden;
  }
}
</style>