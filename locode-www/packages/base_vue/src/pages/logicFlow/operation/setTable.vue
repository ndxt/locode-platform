<template>
  <Modal ref="ModalRef" wrapClassName="full-modal" :after="after" :submit="submit" :close="close"
    :bodyStyle="{ flexDirection: 'column', height: 'calc(100vh - 175px)' }">
    <template #icon>
      <a-tooltip v-if="!row" title="添加表节点">
        <TableOutlined />
      </a-tooltip>
    </template>
    <template #title>
      <a-tabs v-model:activeKey="mode" :tabBarStyle="{ margin: 0 }">
        <a-tab-pane key="1" tab="表结构设计" />
        <a-tab-pane key="2" tab="元数据维护" :disabled="formData?.publishStatus !== 'S'" />
        <a-tab-pane key="3" tab="数据管理" :disabled="formData?.publishStatus !== 'S'" />
      </a-tabs>
    </template>
    <ResetTable v-if="mode === '1'" ref="ResetTableRef" :loading="loading" :formData="formData" />
    <UpdateTable v-else-if="mode === '2'" ref="UpdateTableRef" :loading="loading" :formData="formData" />
    <UpdateMetadata v-else-if="mode === '3'" ref="UpdateMetadataRef" :loading="loading" :formData="formData" />
    <template #footer>
      <a-button @click="ModalRef?.cancel()">关闭</a-button>
      <template v-if="mode !== '3'">
        <a-button class="orange" :loading="loading" @click="ModalRef?.ok({ usePublish: true })">确定并发布</a-button>
        <a-button type="primary" :loading="loading" @click="ModalRef?.ok()">确定</a-button>
      </template>
    </template>
  </Modal>
</template>

<script setup>
import { ref, reactive } from 'vue';
import { message } from 'ant-design-vue';
import { tableApi, metaApi } from '@/api';
import { Modal, ResetTable, UpdateTable, UpdateMetadata } from '@/components';

const props = defineProps({
  row: Object,
  applicationId: { type: String, default: '' },
});
const emits = defineEmits(['ok']);
const ModalRef = ref(null);
const ResetTableRef = ref(null);
const UpdateTableRef = ref(null);
const UpdateMetadataRef = ref(null);
const loading = ref(false);
const mode = ref('1');
const formData = reactive({});
const after = async (read) => {
  mode.value = '1'
  const { row } = props;
  if (row) {
    Object.assign(formData, row);
    const { code, data } = await tableApi.get(row.tableId);
    if (code === 0 && data) {
      Object.assign(formData, data);
    }
  } else {
    Object.assign(formData, { publishStatus: 'N' });
  }
  read();
};
const submit = async ({ usePublish } = {}) => {
  await ResetTableRef.value?.Form().validateFields();
  await UpdateTableRef.value?.Form().validateFields();
  const { metadataJson: { columns } = {} } = formData;
  if (!columns || !columns.length) {
    message.error('表字段不能为空');
    return;
  }
  loading.value = true;
  const { code, data } = await (mode.value === 3 ? metaApi.setTable(formData) : (props.row ? tableApi.set(formData) : tableApi.add(formData)));
  if (code === 0) {
    if (usePublish) {
      await publish(data);
    } else {
      message.success('保存成功');
    }
    emits('ok', { ...formData });
    return true;
  }
  loading.value = false;
};
const publish = async ({ tableId } = {}) => {
  const { code } = await tableApi.publish({ tableId: tableId || formData.tableId });
  if (code === 0) {
    message.success('保存并发布成功');
  }
}
const close = () => {
  ResetTableRef.value?.Form().resetFields();
  UpdateTableRef.value?.Form().resetFields();
  loading.value = false;
};
const open = () => ModalRef.value?.open();

defineExpose({ open });
</script>

<style scoped lang="less"></style>
