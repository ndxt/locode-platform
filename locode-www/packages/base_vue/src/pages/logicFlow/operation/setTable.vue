<template>
  <Modal
    ref="ModalRef"
    :title="`${row ? '修改' : '新建'}表`"
    wrapClassName="full-modal"
    :after="after"
    :submit="submit"
    :close="close"
  >
    <template #icon>
      <a-tooltip v-if="!row" title="添加表节点">
        <TableOutlined />
      </a-tooltip>
    </template>
    <div class="panel_div">
      <div class="left">
        <Form
          ref="FormRef"
          :items="setTableItem({ applicationId })"
          :data="formData"
          :disabled="loading"
          :labelCol="{ span: 4 }"
        >
          <template #tableName>
            <a-input v-model:value="formData.tableName">
              <template #suffix>
                <TranslationOutlined
                  v-if="!translateLoading"
                  class="blue"
                  :class="{ ban: !formData.tableLabelName }"
                  @click="translateEn"
                  style="font-size: 20px"
                />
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
    <template #footer>
      <a-button :loading="publishLoading" @click="publishTable">发布</a-button>
      <a-button @click="ModalRef?.cancel()">取消</a-button>
      <a-button type="primary" :loading="loading" @click="ModalRef?.ok()">确定</a-button>
    </template>
  </Modal>
</template>

<script setup>
import { ref, reactive } from 'vue';
import { message } from 'ant-design-vue';
import { tableApi } from '@/api';
import { getCache, translate } from '@/utils';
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
const FormRef = ref(null);
const userInfo = getCache('userInfo');
const loading = ref(false);
const publishLoading = ref(false);
const translateLoading = ref(false);
const active = ref('1');
const formData = reactive({});
const after = async (read) => {
  active.value = '1';
  Object.keys(formData).forEach((key) => delete formData[key]);
  const { row } = props;
  if (row) {
    const { code, data } = await tableApi.get(row.tableId);
    if (code === 0 && data) {
      Object.assign(formData, data);
    } else {
      Object.assign(formData, row);
    }
    const { metadataJson } = formData;
    !metadataJson?.columns && (metadataJson.columns = []);
    !metadataJson?.indexes && (metadataJson.indexes = []);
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
  const en = await translate(formData.tableLabelName, userInfo.topUnit);
  if (en) {
    formData.tableName = en;
    await FormRef.value.Form.validateFields(['tableName']);
  }
  translateLoading.value = false;
};
const submit = async () => {
  await FormRef.value.Form.validateFields();
  const { metadataJson: { columns } = {} } = formData;
  if (!columns || !columns.length) {
    message.error('表字段不能为空');
    return;
  }
  loading.value = true;
  const { code } = await (props.row ? tableApi.set(formData) : tableApi.add(formData));
  if (code === 0) {
    message.success('保存成功');
    emits('ok', { ...formData });
    return true;
  }
  loading.value = false;
};
const publishTable = async () => {
  publishLoading.value = true;
  loading.value = true;
  try {
    await FormRef.value.Form.validateFields();
    const { metadataJson: { columns } = {} } = formData;
    if (!columns || !columns.length) {
      message.error('表字段不能为空');
      return;
    }
    const { code: saveCode } = await (props.row ? tableApi.set(formData) : tableApi.add(formData));
    if (saveCode !== 0) return;
    const tableId = formData.tableId;
    if (!tableId) {
      message.error('缺少 tableId，无法发布');
      return;
    }
    const { code } = await tableApi.publish({ tableId });
    if (code === 0) {
      message.success('发布成功');
      emits('ok', { ...formData });
      ModalRef.value?.cancel();
    }
  } finally {
    publishLoading.value = false;
    loading.value = false;
  }
};
const close = () => {
  FormRef.value?.Form.resetFields();
  active.value = '1';
  Object.keys(formData).forEach((key) => delete formData[key]);
  loading.value = false;
};
const open = () => ModalRef.value?.open();
const ModalRef = ref(null);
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
