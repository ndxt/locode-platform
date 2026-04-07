<template>
  <Modal :title="`${row ? '重构' : '新建'}表`" wrapClassName="full-modal" :after="after" :submit="submit" :close="close">
    <template #icon>
      <a-tooltip v-if="row" title="重构" placement="left">
        <FileSyncOutlined class="orange" />
      </a-tooltip>
      <a-button v-else class="green">新建</a-button>
    </template>
    <ResetTable ref="ResetTableRef" :loading="loading" :formData="formData" />
  </Modal>
</template>

<script setup>
import { ref, reactive } from 'vue';
import { message } from 'ant-design-vue';
import { tableApi } from '@/api';
import { Modal, ResetTable } from '@/components';

const props = defineProps({
  serviceId: String,
  row: Object,
});
const emits = defineEmits(['ok']);
const ResetTableRef = ref(null);
const loading = ref(false);
const formData = reactive({});
const after = async (read) => {
  const { serviceId, row } = props;
  if (row) {
    const { code, data } = await tableApi.get(row.tableId);
    if (code === 0) {
      Object.assign(formData, data);
    }
  } else {
    Object.assign(formData, { serviceId });
  }
  read();
};
const submit = async () => {
  await ResetTableRef.value.Form().validateFields();
  const { metadataJson: { columns } = {} } = formData;
  if (!columns || !columns.length) {
    message.error('表字段不能为空');
    return;
  }
  loading.value = true;
  const { code } = await (props.row ? tableApi.set(formData) : tableApi.add(formData));
  if (code === 0) {
    message.success('保存成功');
    emits('ok');
    return true;
  }
  loading.value = false;
};
const close = () => {
  ResetTableRef.value?.Form().resetFields();
  loading.value = false;
};
</script>

<style scoped lang="less"></style>
