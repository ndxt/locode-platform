<template>
  <Modal :title="`${row ? '修改' : '新建'}表`" wrapClassName="full-modal" :after="after" :submit="submit" :close="close">
    <template #icon>
      <EditOutlined v-if="row" class="blue" />
      <div v-else style="width: 45px; padding: 5px 10px;">表</div>
    </template>
    <div class="panel_div">
      <div class="left">
        <Form ref="FormRef" :items="setTableItem" :data="formData" :disabled="loading" :labelCol="{ span: 4 }">
          <template #tableName>
            <a-input v-model:value="formData.tableName">
              <template #suffix>
                <TranslationOutlined class="blue" @click="translate" style="font-size: 20px;" />
              </template>
            </a-input>
          </template>
        </Form>
      </div>
      <div class="right">
        <div class="title">
          <SetTableField :mdColumns="formData.mdColumns" @ok="setField" />
        </div>
        <Table ref="TableRef" column="resourceTableFieldColumn" :data="formData.mdColumns">
          <template #fieldType="row">
            <DictSelect v-model:value="row.fieldType" readonly catalogCode="FIELD_TYPE" />
          </template>
          <template #mandatory="row">
            <CheckOutlined v-if="row.mandatory" style="font-size: 16px !important; cursor: default;" />
          </template>
          <template #primaryKey="row">
            <CheckOutlined v-if="row.primaryKey" style="font-size: 16px !important; cursor: default;" />
          </template>
          <template #operation="row">
            <SetTableField :row="row" @ok="data => setField(data, row)" />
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
const loading = ref(false)
const formData = reactive({
  mdColumns: [],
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
  } else {
    read()
  }
}
const translate = async () => {
  const { tableLabelName } = formData
  if (!tableLabelName) {
    message.error('请输入名称')
    return
  }
  const { code, data } = await tableApi.translate({ labelName: tableLabelName })
  if (code === 0) {
    formData.tableName = data
  }
  await FormRef.value.Form.validateFields(['tableName'])
}
const reloadField = async () => {
  const { mdColumns } = formData
  mdColumns.forEach(v => v.columnName = snakeCase(v.columnName).toLowerCase())
  mdColumns.sort((a, b) => a.columnOrder - b.columnOrder)
  await nextTick()
  TableRef.value.reload()
}
const setField = async (data, { columnName } = {}) => {
  const { mdColumns } = formData
  if (columnName) {
    const item = mdColumns.find(f => f.columnName === columnName)
    if (item) {
      Object.assign(item, data)
    }
  } else {
    mdColumns.push(data)
  }
  reloadField()
}
const removeField = async ({ columnName }) => {
  const { mdColumns } = formData
  mdColumns.splice(mdColumns.indexOf(mdColumns.find(f => f.columnName === columnName)), 1)
  reloadField()
}
const submit = async () => {
  await FormRef.value.Form.validateFields()
  loading.value = true
  // const { dataDictionaries, fieldDesc } = formData
  // const data = {
  //   ...formData,
  //   dataDictionaries: flatTree(dataDictionaries),
  //   fieldDesc: JSON.stringify(fieldDesc)
  // }
  // const { code } = await (props.row ? dictApi.set(data) : dictApi.add(data))
  // if (code === 0) {
  //   message.success('保存成功')
  //   emits('ok')
  //   return true
  // }
  loading.value = false
}


// const { databaseCode, databaseName } = inject('db') || {}
// const FormRef = ref(null)
// const AddFielsRef = ref(null)
// const data = ref({
//   databaseCode,
// })
// const submit = async () => {
//   try {
//     await FormRef.value.Form.validate()
//     const params = Object.assign({}, data.value)
//     params.mdColumns = AddFielsRef.value.dataSource || []
//     const res = await mdtable(params)
//     if (res.data.code !== 0) {
//       message.error(res.data.message)
//       return false
//     }
//     const res2 = await batchAddOptRelation([{
//       osId: route.params.appId,
//       optId: route.params.menuId,
//       tableId: res.data.data,
//     }])
//     if (res2.data.code === 0) {
//       emits('reload')
//       return true
//     }
//     return false
//   } catch (e) {
//     message.error('请检查表单项')
//     return false
//   }
// }
const close = () => {
  FormRef.value?.Form.resetFields()
  formData.mdColumns = []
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