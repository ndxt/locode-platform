<template>
  <Modal
    :title="`发布表 ${row.tableName}（${row.tableLabelName}）`"
    :width="800"
    :after="after"
    :submit="submit"
    :close="close"
  >
    <template #icon>
      <a-tooltip title="发布" placement="right">
        <SendOutlined class="orange" />
      </a-tooltip>
    </template>
    <a-textarea v-model:value="sql" :autoSize="{ maxRows: 30 }" />
  </Modal>
</template>

<script setup>
import { ref } from 'vue';
import { message } from 'ant-design-vue';
import { tableApi } from '@/api';
import { Modal } from '@/components';

const props = defineProps({
  database: Object,
  row: Object,
});
const emits = defineEmits(['ok']);
const loading = ref(false);
const sql = ref('');
const after = async (read) => {
  const { database, row } = props;
  const { code, data } = await tableApi.sql({
    tableId: row.tableId,
    dbtype: database.serviceType,
  });
  read();
  if (code === 0) {
    sql.value = data;
  }
};
const submit = async () => {
  loading.value = true;
  const { code } = await tableApi.publish({ tableId: props.row.tableId });
  if (code === 0) {
    message.success('发布成功');
    emits('ok');
    return true;
  }
  loading.value = false;
};
const close = () => {
  loading.value = false;
};
</script>
