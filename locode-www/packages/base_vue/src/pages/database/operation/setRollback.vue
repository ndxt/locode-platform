<template>
  <Modal title="反向工程" :width="600" :after="after" :submit="submit" :close="close">
    <template #icon>
      <a-button class="orange" style="margin-left: 5px">反向工程</a-button>
    </template>
    <Form
      ref="FormRef"
      :items="setRollbackItem({ formData, tableOptions })"
      :data="formData"
      :disabled="loading"
      :labelCol="{ span: 3 }"
    />
  </Modal>
</template>

<script setup>
import { ref, reactive, computed } from 'vue';
import { message } from 'ant-design-vue';
import { metaApi } from '@/api';
import { Modal, Form } from '@/components';
import { setRollbackItem } from '../form_items';

const props = defineProps({
  database: Object,
});
const emits = defineEmits(['ok']);
const FormRef = ref(null);
const loading = ref(false);
const formData = reactive({
  tableMode: '1',
  tableType: 'T',
});
const options = ref([]);
const tableOptions = computed(() =>
  options.value.filter((f) => formData.tableType === f.tableType),
);
const after = async (read) => {
  const { serviceId, serviceName } = props.database;
  Object.assign(formData, { serviceId, serviceName });
  const { code, data } = await metaApi.queryTable(serviceId);
  read();
  if (code === 0 && data && data.length) {
    options.value = data.map((m) => {
      const { tableName, tableLabelName } = m;
      return {
        ...m,
        value: tableName,
        label: `${tableName}（${tableLabelName}）`,
      };
    });
  }
};
const submit = async () => {
  await FormRef.value.Form.validateFields();
  loading.value = true;
  const { serviceId: databaseId, tables } = formData;
  const { code } = await metaApi.sync({
    databaseId,
    tables: tables.join(','),
  });
  if (code === 0) {
    message.success('同步成功');
    emits('ok');
    return true;
  }
  loading.value = false;
};
const close = () => {
  FormRef.value?.Form.resetFields();
  loading.value = false;
};
</script>

<style lang="less" scoped></style>
