<template>
  <Modal :title="`${row ? '修改' : '新建'}引用关系`" :width="1000" :after="after" :submit="submit" :close="close">
    <template #icon>
      <EditOutlined v-if="row" class="blue" />
      <a-button v-else size="small" class="green">新建</a-button>
    </template>
    <div class="panel_div">
      <div class="left">
        <Form ref="FormRef" :items="setFieldRelItem({ tableOptions, changeTable })" :data="formData" :disabled="loading"
          :labelCol="{ span: 6 }" />
      </div>
      <div class="right">
        <div style="margin-bottom: 10px">
          <a-button class="green" size="small" @click="addRow">新增</a-button>
        </div>
        <Table ref="TableRef" column="metadataFieldRelationColumn" :data="formData.referenceColumns">
          <template #parentColumn="row">
            <a-form-item-rest>
              <a-select v-model:value="row.parentColumn" :options="parentFieldsOptions"
                :dropdownMatchSelectWidth="false" size="small" style="width: 100%" />
            </a-form-item-rest>
          </template>
          <template #childColumn="row">
            <a-form-item-rest>
              <a-select v-model:value="row.childColumn" :options="childFieldsOptions" :dropdownMatchSelectWidth="false"
                size="small" style="width: 100%" />
            </a-form-item-rest>
          </template>
          <template #action="row">
            <DeleteOutlined class="red" @click="removeRow(row)" />
          </template>
        </Table>
      </div>
    </div>
  </Modal>
</template>

<script setup>
import { ref, reactive, computed, nextTick } from 'vue'
import { message } from 'ant-design-vue'
import { tableApi, metaApi } from '@/api'
import { Modal, Form, Table } from '@/components'
import { setFieldRelItem } from '../form_items'

const props = defineProps({
  parent: Object,
  parentFields: Array,
  row: Object,
})
const emits = defineEmits(['ok'])
const FormRef = ref(null)
const TableRef = ref(null)
const loading = ref(false)
const formData = reactive({})
const parentFieldsOptions = computed(() => {
  return props.parentFields
    .filter(f => f.columnName !== undefined)
    .map(m => ({ value: m.columnName, label: `${m.columnName}（${m.fieldLabelName || m.columnName}）` }))
})
const tableOptions = ref([])
const childFieldsOptions = ref([])
const after = async read => {
  const { parent: { serviceId, tableId, tableName: parentTable }, row } = props
  Object.assign(formData, { serviceId, parentTableId: tableId, parentTable, referenceColumns: [] })
  const { code, data: { objList } = {} } = await tableApi.list({
    databaseId: serviceId,
    pageSize: -1,
  })
  if (code === 0 && objList && objList.length) {
    tableOptions.value = objList.map(m => {
      return {
        value: m.tableId,
        label: m.tableName,
        disabled: tableId === m.tableId,
      }
    })
  }
  if (row) {
    Object.assign(formData, row)
    changeTable(formData.childTableId)
    const { relationDetail } = row
    if (relationDetail && Object.keys(relationDetail).length) {
      for (const key in relationDetail) {
        formData.referenceColumns.push({
          parentColumn: key,
          childColumn: relationDetail[key],
        })
      }
    }
  }
  await nextTick();
  TableRef.value?.reload();
  read()
}
const changeTable = async tableId => {
  childFieldsOptions.value = []
  const { code, data: { objList } = {} } = await metaApi.listField({
    tableId,
    pageSize: -1,
  })
  if (code === 0 && objList && objList.length) {
    objList.forEach(v => {
      v.value = v.columnName
      v.label = `${v.columnName}（${v.fieldLabelName || v.columnName}）`
    })
    childFieldsOptions.value = objList
  }
}
const addRow = () => {
  formData.referenceColumns.push({ parentColumn: '', childColumn: '' });
  TableRef.value?.reload();
};
const removeRow = (row) => {
  const idx = formData.referenceColumns.indexOf(row);
  if (idx > -1) formData.referenceColumns.splice(idx, 1);
  TableRef.value?.reload();
};
const submit = async () => {
  await FormRef.value.Form.validateFields()
  const { referenceColumns } = formData
  if (!referenceColumns.length) {
    message.error('请至少配置一条字段映射');
    return;
  }
  const hasInvalidRow = referenceColumns.some(({ parentColumn, childColumn }) => !parentColumn || !childColumn);
  if (hasInvalidRow) {
    message.error('字段映射存在未填写项');
    return;
  }
  const duplicateKeys = new Set();
  const hasDuplicate = referenceColumns.some(({ parentColumn, childColumn }) => {
    const key = `${parentColumn}__${childColumn}`;
    if (duplicateKeys.has(key)) return true;
    duplicateKeys.add(key);
    return;
  });
  if (hasDuplicate) {
    message.error('字段映射存在重复项');
    return;
  }
  formData.relationDetail = referenceColumns.reduce((result, { parentColumn, childColumn }) => {
    result[parentColumn] = childColumn
    return result
  }, {})
  delete formData.referenceColumns
  loading.value = true
  const { code } = await (props.row ? metaApi.setRel(formData) : metaApi.addRel(formData))
  if (code === 0) {
    message.success('保存成功')
    emits('ok')
    return true
  }
  loading.value = false
}
const close = () => {
  FormRef.value?.Form.resetFields()
  childFieldsOptions.value = []
  loading.value = false
}
</script>

<style scoped lang="less">
.panel_div {
  flex: auto;
  display: flex;
  overflow: hidden;

  .left {
    width: 350px;
    flex: none;
    padding-right: 10px;
    overflow: hidden auto;
  }

  .right {
    flex: auto;
    display: flex;
    flex-direction: column;
    padding-left: 10px;
    overflow: hidden auto;
  }
}
</style>