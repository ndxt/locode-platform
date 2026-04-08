<template>
  <!--  字段数据  -->
  <div class="panel_div">
    <div class="left">
      <Form :items="updateMetadataItem({ fieldOptions })" :data="formData" :disabled="loading"
        :labelCol="{ span: 4 }" />
    </div>
    <div class="right">
      <div style="margin-bottom: 10px;">
        <SetFieldData :parent="formData" :fieldOptions="fieldOptions" />
      </div>
      <Table ref="TableRef" :trendsColumn="fieldColumns" :query="metaDataApi.list">
        <template #operation="row">
          <SetFieldData :parent="formData" :fieldOptions="fieldOptions" :row="row" @ok="reload" />
          <a-popconfirm :title="`删除（${row.relationName}）？`" @confirm="remove(row)" placement="topRight">
            <DeleteOutlined class="red" />
          </a-popconfirm>
        </template>
      </Table>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, nextTick, onMounted } from 'vue'
import { message } from 'ant-design-vue'
import { metaDataApi } from '@/api'
import { Form, Table } from '@/components'
import { updateMetadataItem } from './form_items'
import SetFieldData from './operation/setFieldData.vue'

const props = defineProps({
  loading: { type: Boolean, default: false },
  formData: { type: Object, default: () => { } },
})
const emits = defineEmits(['ok'])
const TableRef = ref(null)
const fieldOptions = computed(() => {
  return (props.formData?.metadataJson?.columns || [])
    .filter(f => f.columnName !== undefined)
    .map(m => ({ ...m, value: m.columnName, label: `${m.columnName}（${m.fieldLabelName || m.columnName}）` }))
})
const fieldColumns = computed(() => {
  let columns = [...fieldOptions.value]
  const { formData: { fields = [] } = {} } = props
  if (fields && fields.length) {
    columns = columns.filter(f => fields.includes(f.columnName))
  }
  return columns
    .map(({ columnName }) => ({ title: columnName, dataIndex: columnName }))
    .concat({ title: '操作', dataIndex: 'operation', width: 50 })
})
const init = () => {
  reload()
}
const reload = async () => {
  await nextTick()
  await TableRef.value.reload({
    tableId: props.formData.tableId,
  })
  // await metaDataApi.get(props.formData.tableId)
}
const remove = async ({ pageId }) => {
  const { code } = await metaDataApi.remove(pageId)
  if (code === 0) {
    message.success('删除成功')
    await reload()
  }
}

onMounted(init)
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
