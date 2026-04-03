<template>
  <Modal
    :title="`${row ? '修改' : '新建'}关联关系`"
    :width="500"
    :after="after"
    :submit="submit"
    :close="close"
  >
    <template #icon>
      <EditOutlined v-if="row" class="blue" />
      <a-button v-else class="green">新建</a-button>
    </template>
    <Form
      ref="FormRef"
      :items="setTableRelItem({ tableOptions })"
      :data="formData"
      :disabled="loading"
      :labelCol="{ span: 3 }"
    />
  </Modal>
</template>

<script setup>
import { ref, reactive } from 'vue';
import { message } from 'ant-design-vue';
import { metaApi } from '@/api';
import { Modal, Form } from '@/components';
import { setTableRelItem } from '../form_items';

const props = defineProps({
  parant: Object,
  row: Object,
});
const emits = defineEmits(['ok']);
const FormRef = ref(null);
const loading = ref(false);
const formData = reactive({});
const tableOptions = ref([]);
const after = async (read) => {
  const { parant, row } = props;
  const { serviceId, serviceName, tableId } = parant;
  Object.assign(formData, { serviceId, serviceName, tableId });
  const { code, data } = await metaApi.listTable(serviceId);
  read();
  if (code === 0 && data && data.length) {
    tableOptions.value = data.map((m) => {
      const { tableName, tableLabelName } = m;
      return {
        ...m,
        value: tableName,
        label: `${tableName}（${tableLabelName}）`,
      };
    });
  }
  if (row) {
    Object.assign(formData, row);
  }
};
const submit = async () => {
  await FormRef.value.Form.validateFields();
  loading.value = true;
  const { code } = await metaApi.addRel(formData);
  if (code === 0) {
    message.success('保存成功');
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
