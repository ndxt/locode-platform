<template>
  <Modal title="编辑表" wrapClassName="full-modal" :after="after" :submit="submit" :close="close">
    <template #icon>
      <EditOutlined class="blue" />
    </template>
    <UpdateTable ref="UpdateTableRef" :loading="loading" :formData="formData" />
  </Modal>
</template>

<script setup>
import { ref, reactive } from 'vue';
import { message } from 'ant-design-vue'
import { metaApi } from '@/api';
import { Modal, UpdateTable } from '@/components';

const props = defineProps({
  row: Object,
});
const emits = defineEmits(['ok']);
const UpdateTableRef = ref(null);
const loading = ref(false);
const formData = reactive({});
const after = async (read) => {
  const { row } = props;
  if (row) {
    const { code, data } = await metaApi.getTable(row.tableId);
    if (code === 0) {
      Object.assign(formData, data);
    }
  }
  read();
};
const submit = async () => {
  await UpdateTableRef.value.Form().validateFields();
  loading.value = true;
  const { code } = await metaApi.setTable(formData);
  if (code === 0) {
    message.success('保存成功');
    emits('ok');
    return true;
  }
  loading.value = false;
};
const close = () => {
  UpdateTableRef.value.Form().resetFields();
  loading.value = false;
};
</script>

<style scoped lang="less"></style>
