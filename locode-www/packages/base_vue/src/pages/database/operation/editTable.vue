<template>
  <Modal title="编辑表" wrapClassName="full-modal" :after="after" :submit="submit" :close="close">
    <template #icon>
      <EditOutlined class="blue" />
    </template>
    <UpdateTable ref="UpdateTableRef"  :loading="loading" :formData="formData" />
    <!-- <div class="panel_div">
      <div class="left">
        <Form ref="FormRef" :items="editTableItem" :data="formData" :disabled="loading" :labelCol="{ span: 6 }" />
      </div>
      <div class="right">
        <a-tabs v-model:activeKey="active" @change="reloadRight">
          <a-tab-pane key="1" tab="字段信息" />
          <a-tab-pane key="2" tab="关联关系" />
          <template #rightExtra>
            <SetTableRel v-if="active === '2'" :parant="formData" @ok="reloadRight" />
          </template>
        </a-tabs>
        <Table v-if="active === '1'" ref="FieldRef" column="resourceTableField2Column" :query="metaApi.listField">
          <template #mandatory="row">
            <CheckOutlined v-if="row.mandatory" class="mark_check" />
          </template>
          <template #primaryKey="row">
            <CheckOutlined v-if="row.primaryKey" class="mark_check" />
          </template>
          <template #autoCreateRule="row">
            {{AUTO_RULE_TYPE.find((f) => f.dataCode === row.autoCreateRule)?.dataValue}}
          </template>
          <template #operation="row">
            <EditTableField :database="database" :row="row" @ok="reloadRight" />
          </template>
        </Table>
        <Table v-else ref="RelRef" column="resourceTableRelColumn" :query="metaApi.listRel">
          <template #operation="row">
            <SetTableRel :parant="formData" :row="row" @ok="reloadRight" />
            <a-popconfirm :title="`删除关联（${row.relationName}）？`" @confirm="removeRel(row)" placement="topRight">
              <DeleteOutlined class="red" />
            </a-popconfirm>
          </template>
        </Table>
      </div>
    </div> -->
  </Modal>
</template>

<script setup>
import { ref, reactive, nextTick } from 'vue';
// import { useStore } from 'vuex';
import { tableApi, metaApi } from '@/api';
import { Modal, Form, Table, UpdateTable } from '@/components';
// import { editTableItem } from '../form_items';
// import EditTableField from './editTableField.vue';
// import SetTableRel from './setTableRel.vue';

const props = defineProps({
  // database: Object,
  row: Object,
});
const emits = defineEmits(['ok']);
const UpdateTableRef = ref(null);
// const FieldRef = ref(null);
// const RelRef = ref(null);
// const store = useStore();
// const AUTO_RULE_TYPE = store.getters.getDict('AUTO_RULE_TYPE');
const loading = ref(false);
// const active = ref('1');
const formData = reactive({});
const after = async (read) => {
  const { database, row } = props;
  // const { serviceId, serviceName } = database;
  // Object.assign(formData, { serviceId, serviceName });
  if (row) {
    const { code, data } = await metaApi.getTable(row.tableId);
    if (code === 0) {
      Object.assign(formData, data);
    }
  }
  read();
  // reloadRight();
};
// const reloadRight = async () => {
//   await nextTick();
//   const params = {
//     tableId: props.row.tableId,
//   };
//   if (active.value === '1') {
//     await FieldRef.value.reload(params);
//   } else {
//     await RelRef.value.reload(params);
//   }
// };
// const removeRel = async () => { };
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
  // formData.metaColumns = [];
  loading.value = false;
};
</script>

<style scoped lang="less">
// .panel_div {
//   flex: auto;
//   display: flex;
//   overflow: hidden;

//   .title {
//     margin-bottom: 10px;
//   }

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
// }
</style>
