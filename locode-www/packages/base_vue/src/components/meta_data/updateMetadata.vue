<template>
  <!--  字段数据  -->
  <div class="panel_div">
    <div class="left">
      <Form :items="updateMetadataItem({ fieldOptions, onChange })" :data="formData" :disabled="loading"
        :labelCol="{ span: 4 }" />
    </div>
    <div class="right">
      <SetFieldData />
      <Table ref="TableRef" column="metadataFieldInfoColumn" :query="metaDataApi.list">
        <template #operation="row">
          <SetFieldData :parent="formData" :row="row" @ok="reload" />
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
import { useStore } from 'vuex'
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
const store = useStore()
const AUTO_RULE_TYPE = store.getters.getDict('AUTO_RULE_TYPE')
const metaJson = computed(() => props.formData.metadataJson || {})
const fieldOptions = computed(() => {
  return metaJson.value.columns
    .filter(f => f.columnName !== undefined)
    .map(m => ({ value: m.columnName, label: `${m.columnName}（${m.fieldLabelName || m.columnName}）` }))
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
const remove = async () => {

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
