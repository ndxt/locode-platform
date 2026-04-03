<template>
  <Modal title="批量删除表字段" :width="500" :after="after" :submit="submit" :close="close">
    <template #icon>
      <a-tooltip title="这是一个重构操作" placement="right">
        <div style="width: 75px; padding: 5px 10px">删除表字段</div>
      </a-tooltip>
    </template>
    <Form
      ref="FormRef"
      :items="delTableFieldItem"
      :data="formData"
      :disabled="loading"
      :labelCol="{ span: 3 }"
    >
      <template #tables>
        <ul v-if="tables.length">
          <li v-for="v in tables">{{ v.tableName }}（{{ v.tableLabelName }}）</li>
        </ul>
        <div v-else>全部表</div>
      </template>
    </Form>
  </Modal>
</template>

<script setup>
import { ref, reactive } from 'vue';
import { message } from 'ant-design-vue';
import { metaApi } from '@/api';
import { Modal, Form } from '@/components';
import { delTableFieldItem } from '../form_items';

const props = defineProps({
  database: Object,
  tables: Array,
});
const emits = defineEmits(['ok']);
const FormRef = ref(null);
const loading = ref(false);
const formData = reactive({});
const after = async (read) => {
  read();
  const { database, tables } = props;
  const { serviceId, serviceName } = database;
  Object.assign(
    formData,
    { serviceId, serviceName },
    {
      filterType: tables.length ? 'select' : 'database',
      tableIds: tables.map((m) => m.tableId),
    },
  );
};
const submit = async () => {
  const { serviceId: databaseId, filterType, tableIds } = formData;
  loading.value = true;
  const { code } = await metaApi.batchTableAttr({
    filter: { databaseId, filterType, tableIds },
    props: {},
  });
  if (code === 0) {
    message.success('删除成功');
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

<style lang="less" scoped>
ul {
  max-height: 300px;
  overflow: hidden auto;
  font-size: 12px;
}
</style>
