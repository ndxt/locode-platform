<template>
  <Modal ref="ModalRef" :title="`${edge?.id ? '修改' : '新增'}引用关系`" :width="1000" :after="after" :submit="submit"
    :close="close" :bodyStyle="{ display: 'flex', maxHeight: '600px' }">
    <div class="panel_div">
      <div class="left">
        <Form ref="FormRef" :items="setRelationItem" :data="formData" :labelCol="{ span: 6 }" />
      </div>
      <div class="right">
        <div style="margin-bottom: 10px">
          <a-button size="small" @click="addRow">新增</a-button>
        </div>
        <Table ref="TableRef" column="lfRelationColumn" :data="formData.referenceColumns">
          <template #parentColumn="row">
            <a-form-item-rest>
              <a-select v-model:value="row.parentColumn" :options="sourceFields" :dropdownMatchSelectWidth="false"
                size="small" style="width: 100%" />
            </a-form-item-rest>
          </template>
          <template #childColumn="row">
            <a-form-item-rest>
              <a-select v-model:value="row.childColumn" :options="targetFields" :dropdownMatchSelectWidth="false"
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
import { ref, reactive, nextTick } from 'vue';
import { message } from 'ant-design-vue';
import { Modal, Form, Table } from '@/components';
import { setRelationItem } from '../form_items';

const props = defineProps({
  edge: Object,
});
const emits = defineEmits(['ok', 'cancel']);

const ModalRef = ref(null);
const FormRef = ref(null);
const TableRef = ref(null);
const formData = reactive({
  sourceNodeId: '',
  targetNodeId: '',
  relationName: '',
  relationComment: '',
  syncToMetadata: false,
  referenceColumns: [],
});

const sourceFields = ref([]);
const targetFields = ref([]);

const addRow = () => {
  formData.referenceColumns.push({ parentColumn: undefined, childColumn: undefined });
  TableRef.value?.reload();
};

const removeRow = (row) => {
  const idx = formData.referenceColumns.indexOf(row);
  if (idx > -1) formData.referenceColumns.splice(idx, 1);
  TableRef.value?.reload();
};

const getFieldOptions = (properties) => {
  const { metadataJson } = properties || {};
  const { columns } = metadataJson || {};
  if (!columns) return [];
  return columns
    .filter((c) => c.columnName)
    .map((c) => ({ value: c.columnName, label: `${c.columnName}（${c.fieldLabelName}）`, data: c }));
};

const after = async (read) => {
  const { edge } = props;
  if (edge) {
    const { sourceNode, targetNode, properties } = edge;
    const srcProps = sourceNode?.properties || {};
    const tgtProps = targetNode?.properties || {};
    sourceFields.value = getFieldOptions(srcProps);
    targetFields.value = getFieldOptions(tgtProps);
    Object.assign(formData, {
      sourceNodeId: edge.sourceNodeId || sourceNode?.id || '',
      targetNodeId: edge.targetNodeId || targetNode?.id || '',
      relationName: properties?.relationName || `${srcProps.tableName || ''} - ${tgtProps.tableName || ''}`,
      relationComment: properties?.relationComment || '',
      syncToMetadata: properties?.syncToMetadata || false,
      referenceColumns: properties?.referenceColumns ? [...properties.referenceColumns] : [],
    });
  }
  read();
  await nextTick();
  TableRef.value?.reload();
};

const submit = async () => {
  await FormRef.value.Form.validateFields();
  const { relationName, relationComment, syncToMetadata, referenceColumns } = formData;
  if (!referenceColumns.length) {
    message.error('请至少配置一条字段映射');
    return;
  }
  const hasInvalidRow = referenceColumns.some(
    ({ parentColumn, childColumn }) => !parentColumn || !childColumn,
  );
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
  emits('ok', {
    relationName,
    relationComment,
    syncToMetadata,
    referenceColumns: [...referenceColumns],
  });
  message.success('保存成功');
  return true;
};

const close = () => {
  FormRef.value?.Form.resetFields();
  Object.assign(formData, {
    sourceNodeId: '',
    targetNodeId: '',
    relationName: '',
    relationComment: '',
    syncToMetadata: false,
    referenceColumns: [],
  });
  emits('cancel');
};

const open = () => ModalRef.value?.open();
defineExpose({ open });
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
