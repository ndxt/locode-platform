<template>
  <div style="margin-bottom: 10px;">
    <a-button size="small" class="green" @click="add">新建</a-button>
  </div>
  <Table id="set_field_index" ref="TableRef" column="metadataFieldIndexColumn" :data="metaJson.indexes">
    <template #indexName="row">
      <a-form-item-rest>
        <a-input v-model:value="row.indexName" size="small" />
      </a-form-item-rest>
    </template>
    <template #indexFields="row">
      <a-form-item-rest>
        <a-select v-model:value="row.indexFields" showSearch :options="fieldsOption" :dropdownMatchSelectWidth="false"
          size="small" style="width: 100%;" />
      </a-form-item-rest>
    </template>
    <template #indexType="row">
      <a-form-item-rest>
        <DictSelect v-model:value="row.indexType" :allowClear="false" catalogCode="INDEX_TYPE" size="small"
          style="width: 100%;" />
      </a-form-item-rest>
    </template>
    <template #indexComment="row">
      <Modal title="索引描述" :width="400" :footer="null">
        <template #icon>
          <a-form-item-rest>
            <a-input v-model:value="row.indexComment" readonly size="small" />
          </a-form-item-rest>
        </template>
        <a-textarea v-model:value="row.indexComment" :rows="5" />
      </Modal>
    </template>
    <template #operation="row">
      <DeleteOutlined class="red" @click="remove(row)" />
    </template>
  </Table>
</template>

<script setup>
import { ref, computed, nextTick, onMounted } from 'vue'
import { bottoming } from '@/utils'
import { Table, Modal, DictSelect } from '@/components'

const props = defineProps({
  formData: Object,
})
const emits = defineEmits(['ok'])
const TableRef = ref(null)
const metaJson = computed(() => props.formData.metadataJson || {})
const fieldsOption = computed(() => {
  return metaJson.value.columns
    .filter(f => f.columnName !== undefined)
    .map(m => ({ value: m.columnName, label: `${m.columnName}（${m.fieldLabelName || m.columnName}）` }))
})
const reload = async () => {
  await nextTick()
  TableRef.value.reload()
}
const add = () => {
  const { indexes } = metaJson.value
  indexes.push({
    index: indexes.length + 1,
    indexType: 'NORMAL',
  })
  reload()
  bottoming('set_field_index')
}
const remove = (row) => {
  const { indexes } = metaJson.value
  indexes.splice(indexes.indexOf(row), 1)
  reload()
}

onMounted(reload)
</script>

<style scoped lang="less"></style>