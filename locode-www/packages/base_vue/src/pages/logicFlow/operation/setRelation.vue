<template>
  <Modal ref="ModalRef" :title="`${edge?.id ? '修改' : '新增'}引用关系`" :width="1000" :after="after" :submit="submit"
    :close="close">
    <template #icon><span /></template>
    <div class="panel_div">
      <div class="left">
        <Form ref="FormRef" :items="setRelationItem" :data="formData" :labelCol="{ span: 6 }" />
      </div>
      <div class="right">
        <div style="margin-bottom: 10px;">
          <a-button size="small" @click="addRow">新增</a-button>
        </div>
        <Table ref="TableRef" column="relationColumn" :data="formData.columns">
          <template #sourceColumn="row">
            <a-form-item-rest>
              <a-select v-model:value="row.sourceColumn" :options="sourceFields" size="small" style="width: 100%" />
            </a-form-item-rest>
          </template>
          <template #targetColumn="row">
            <a-form-item-rest>
              <a-select v-model:value="row.targetColumn" :options="targetFields" size="small" style="width: 100%" />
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
import { ref, reactive, nextTick } from 'vue'
import { message } from 'ant-design-vue'
import { Modal, Form, Table } from '@/components'
import { setRelationItem } from '../form_items'

const props = defineProps({
  edge: Object,
})
const emits = defineEmits(['ok', 'cancel'])

const ModalRef = ref(null)
const FormRef = ref(null)
const TableRef = ref(null)
const formData = reactive({
  sourceTableName: '',
  targetTableName: '',
  relationName: '',
  relationComment: '',
  columns: [],
})

const sourceFields = ref([])
const targetFields = ref([])

const addRow = () => {
  formData.columns.push({ sourceColumn: undefined, targetColumn: undefined })
  TableRef.value?.reload()
}

const removeRow = (row) => {
  const idx = formData.columns.indexOf(row)
  if (idx > -1) formData.columns.splice(idx, 1)
  TableRef.value?.reload()
}

const getFieldOptions = (properties) => {
  const { metadataJson } = properties || {}
  const { columns } = metadataJson || {}
  if (!columns) return []
  return columns
    .filter(c => c.columnName)
    .map(c => ({ value: c.columnName, label: c.columnName }))
}

const after = async (read) => {
  const { edge } = props
  if (edge) {
    const { sourceNode, targetNode, properties } = edge
    const srcProps = sourceNode?.properties || {}
    const tgtProps = targetNode?.properties || {}
    sourceFields.value = getFieldOptions(srcProps)
    targetFields.value = getFieldOptions(tgtProps)
    Object.assign(formData, {
      sourceTableName: srcProps.tableName || '',
      targetTableName: tgtProps.tableName || '',
      relationName: properties?.relationName || `${srcProps.tableName || ''} - ${tgtProps.tableName || ''}`,
      relationComment: properties?.relationComment || '',
      columns: properties?.columns ? [...properties.columns] : [],
    })
  }
  read()
  await nextTick()
  TableRef.value?.reload()
}

const submit = async () => {
  await FormRef.value.Form.validateFields()
  const { relationName, relationComment, columns } = formData
  emits('ok', { relationName, relationComment, columns: [...columns] })
  message.success('保存成功')
  return true
}

const close = () => {
  FormRef.value?.Form.resetFields()
  Object.assign(formData, {
    sourceTableName: '', targetTableName: '',
    relationName: '', relationComment: '', columns: [],
  })
  emits('cancel')
}

const open = () => ModalRef.value?.open()
defineExpose({ open })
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
