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
        <a-tab-pane key="2" tab="元数据维护" />
        <a-tab-pane key="3" tab="数据管理" disabled />
      </a-tabs>
    </template>
    <div v-if="mode === '1'" class="panel_div">
      <div class="left">
        <Form ref="FormRef" :items="setTableItem({ applicationId, isEdit: !!row })" :data="formData" :disabled="loading"
          :labelCol="{ span: 4 }">
          <template #tableName>
            <a-input v-model:value="formData.tableName">
              <template #suffix>
                <TranslationOutlined v-if="!translateLoading" class="blue" :class="{ ban: !formData.tableLabelName }"
                  @click="translateEn" style="font-size: 20px" />
                <LoadingOutlined v-else class="blue" style="font-size: 20px" />
              </template>
            </a-input>
          </template>
        </Form>
      </div>
      <div class="right">
        <a-tabs v-model:activeKey="active">
          <a-tab-pane key="1" tab="字段明细" />
          <a-tab-pane key="2" tab="索引" />
          <a-tab-pane key="3" tab="DDL" :disabled="!formData.tableId" />
        </a-tabs>
        <SetTableFieldList v-if="active === '1'" :formData="formData" />
        <SetTableFieldIndex v-else-if="active === '2'" :formData="formData" />
        <SetTableFieldCode v-else-if="active === '3'" :formData="formData" language="sql" />
      </div>
    </div>
    <div v-else-if="mode === '2'" class="panel_div">

    </div>
    <div v-else-if="mode === '3'" class="panel_div">

    </div>
    <template #footer>
      <a-button @click="ModalRef?.cancel()">取消</a-button>
      <a-button class="orange" :loading="loading" @click="ModalRef?.ok({ publish: true })">确定并发布</a-button>
      <a-button type="primary" :loading="loading" @click="ModalRef?.ok()">确定</a-button>
    </template>
  </Modal>
</template>

<script setup>
import { ref, reactive, computed } from 'vue';
import { useStore } from 'vuex'
import { message } from 'ant-design-vue';
import { tableApi } from '@/api';
import { translate } from '@/utils';
import { Modal, Form } from '@/components';
import { setTableItem } from '../form_items';
import SetTableFieldList from '@/pages/database/operation/setTableFieldList.vue';
import SetTableFieldIndex from '@/pages/database/operation/setTableFieldIndex.vue';
import SetTableFieldCode from '@/pages/database/operation/setTableFieldCode.vue';

const props = defineProps({
  row: Object,
  applicationId: { type: String, default: '' },
});
const emits = defineEmits(['ok']);
const ModalRef = ref(null);
const FormRef = ref(null);
const store = useStore()
const topUnit = computed(() => store.getters.userInfo?.topUnit)
const loading = ref(false);
const translateLoading = ref(false);
const mode = ref('1');
const active = ref('1');
const formData = reactive({});
const after = async (read) => {
  const { row } = props;
  if (row) {
    const { code, data } = await tableApi.get(row.tableId);
    if (code === 0) {
      Object.assign(formData, data);
      const { metadataJson } = formData;
      !metadataJson?.columns && (metadataJson.columns = []);
      !metadataJson?.indexes && (metadataJson.indexes = []);
    }
  } else {
    formData.metadataJson = {
      columns: [
        { index: 1, fieldType: 'string', maxLength: '32' },
        { index: 2, fieldType: 'string', maxLength: '32' },
        { index: 3, fieldType: 'string', maxLength: '32' },
        { index: 4, fieldType: 'string', maxLength: '32' },
        { index: 5, fieldType: 'string', maxLength: '32' },
      ],
      indexes: [],
    };
  }
  read();
};
const translateEn = async () => {
  if (!formData.tableLabelName) return;
  translateLoading.value = true;
  const en = await translate(formData.tableLabelName, topUnit.value);
  if (en) {
    formData.tableName = en;
    await FormRef.value.Form.validateFields(['tableName']);
  }
  translateLoading.value = false;
};
const submit = async ({ publish } = {}) => {
  await FormRef.value.Form.validateFields();
  const { metadataJson: { columns } = {} } = formData;
  if (!columns || !columns.length) {
    message.error('表字段不能为空');
    return;
  }
  loading.value = true;
  const { code, data } = await (props.row ? tableApi.set(formData) : tableApi.add(formData));
  if (code === 0) {
    if (publish) {
      const { code: publishCode } = await tableApi.publish({ tableId: data?.tableId || formData.tableId });
      if (publishCode === 0) {
        message.success('保存并发布成功');
      }
    } else {
      message.success('保存成功');
    }
    emits('ok', { ...formData });
    return true;
  }
  loading.value = false;
};
const close = () => {
  FormRef.value?.Form.resetFields();
  loading.value = false;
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
