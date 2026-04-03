<template>
  <Modal :title="`${row ? '重构' : '新建'}表`" wrapClassName="full-modal" :after="after" :submit="submit" :close="close">
    <template #icon>
      <a-tooltip v-if="row" title="重构" placement="left">
        <FileSyncOutlined class="orange" />
      </a-tooltip>
      <a-button v-else class="green">新建</a-button>
    </template>
    <ResetTable ref="ResetTableRef" :loading="loading" :formData="formData" />
    <!-- <div class="panel_div">
      <div class="left">
        <Form ref="FormRef" :items="setTableItem" :data="formData" :disabled="loading" :labelCol="{ span: 4 }">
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
    </div> -->
  </Modal>
</template>

<script setup>
import { ref, reactive, computed } from 'vue';
// import { useStore } from 'vuex';
import { message } from 'ant-design-vue';
import { tableApi } from '@/api';
// import { translate } from '@/utils';
import { Modal, Form, ResetTable } from '@/components';
// import { setTableItem } from '../form_items';
// import SetTableFieldList from './setTableFieldList.vue';
// import SetTableFieldIndex from './setTableFieldIndex.vue';
// import SetTableFieldCode from './setTableFieldCode.vue';

const props = defineProps({
  serviceId: String,
  row: Object,
});
const emits = defineEmits(['ok']);
const ResetTableRef = ref(null);
// const store = useStore();
// const topUnit = computed(() => store.getters.userInfo?.topUnit);
const loading = ref(false);
// const translateLoading = ref(false);
// const active = ref('1');
const formData = reactive({});
const after = async (read) => {
  const { serviceId, row } = props;
  if (row) {
    const { code, data } = await tableApi.get(row.tableId);
    if (code === 0) {
      Object.assign(formData, data);
      // const { metadataJson } = formData;
      // !metadataJson?.columns && (metadataJson.columns = []);
      // !metadataJson?.indexes && (metadataJson.indexes = []);
    }
    // } else {
    //   formData.metadataJson = {
    //     columns: [
    //       { index: 1, fieldType: 'string', maxLength: '32' },
    //       { index: 2, fieldType: 'string', maxLength: '32' },
    //       { index: 3, fieldType: 'string', maxLength: '32' },
    //       { index: 4, fieldType: 'string', maxLength: '32' },
    //       { index: 5, fieldType: 'string', maxLength: '32' },
    //     ],
    //     indexes: [],
    //   };
  } else {
    Object.assign(formData, { serviceId });
  }
  read();
};
// const translateEn = async () => {
//   if (!formData.tableLabelName) return;
//   translateLoading.value = true;
//   const en = await translate(formData.tableLabelName, topUnit.value);
//   if (en) {
//     formData.tableName = en;
//     await FormRef.value.Form.validateFields(['tableName']);
//   }
//   translateLoading.value = false;
// };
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

<style scoped lang="less">
// .panel_div {
//   flex: auto;
//   display: flex;
//   overflow: hidden;

//   .left {
//     width: 400px;
//     flex: none;
//     padding-right: 10px;
//     overflow: hidden auto;
//   }

//   .right {
//     flex: auto;
//     display: flex;
//     flex-direction: column;
//     padding-left: 10px;
//     overflow: hidden;
//   }
// }</style>
