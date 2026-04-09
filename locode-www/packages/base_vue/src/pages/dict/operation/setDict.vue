<template>
  <Modal
    :title="`${row ? '修改' : '新建'}字典`"
    wrapClassName="full-modal"
    :after="after"
    :submit="submit"
    :close="close"
  >
    <template #icon>
      <EditOutlined v-if="row" class="blue" />
      <a-button v-else class="green">新建</a-button>
    </template>
    <div class="panel_div">
      <div class="left">
        <Form
          ref="FormRef"
          :items="row ? setDictItem : addDictItem({ isSystem })"
          :data="formData"
          :disabled="loading"
          :labelCol="{ span: 6 }"
        />
        <Form
          :items="setDictFieldDescItem"
          :data="fieldDesc"
          :disabled="loading"
          :labelCol="{ span: 6 }"
        />
      </div>
      <div class="right">
        <div class="title">
          <a-button v-if="row" @click="download" style="margin-right: 10px">导出</a-button>
          <a-upload
            v-if="row"
            :showUploadList="false"
            accept=".xls,.xlsx"
            :beforeUpload="() => false"
            @change="importExcel"
          >
            <a-button style="margin-right: 10px">导入</a-button>
          </a-upload>
          <SyncDict :parent="formData" />
          <SetDictDetail :dataOrder="formData.dataDictionaries.length + 1" @ok="setDetail" />
        </div>
        <Table
          ref="TableRef"
          defaultExpandAllRows
          v-model:expandedRowKeys="expandKeys"
          column="resourceDictDetailColumn"
          :data="formData.dataDictionaries"
          :useOrder="false"
        >
          <template #dataStatus="row">
            <CheckOutlined v-if="row.dataStatus === 'T'" class="mark_check" />
          </template>
          <template #operation="row">
            <SetDictDetail icon :row="row" @ok="setDetail" />
            <SetDictDetail :row="row" @ok="(data) => setDetail(data, row)" />
            <a-popconfirm
              :title="`删除明细（${row.dataValue}）？`"
              @confirm="removeDetail(row)"
              placement="topRight"
            >
              <DeleteOutlined v-if="!row.children && !row.children?.length" class="red" />
            </a-popconfirm>
          </template>
        </Table>
      </div>
    </div>
  </Modal>
</template>

<script setup>
import { ref, reactive, computed } from 'vue';
import { useStore } from 'vuex';
import { message } from 'ant-design-vue';
import { dictApi } from '@/api';
import { flatTree, buildTree } from '@/utils';
import { Modal, Table, Form } from '@/components';
import { addDictItem, setDictItem, setDictFieldDescItem } from '../form_items';
import SyncDict from './syncDict.vue';
import SetDictDetail from './setDictDetail.vue';

const props = defineProps({
  row: Object,
  topOptId: String,
  appInfo: Object,
});
const emits = defineEmits(['ok']);
const FormRef = ref(null);
const TableRef = ref(null);
const store = useStore();
const topUnit = computed(() => store.getters.userInfo?.topUnit);
const isSystem = computed(() => store.state.isSystem);
const loading = ref(false);
const formData = reactive({
  topUnit: topUnit.value,
  catalogStyle: 'F',
  catalogType: 'L',
  dataDictionaries: [],
});
const fieldDesc = reactive({
  dataCode: '',
  dataValue: '',
  dataOrder: '',
  parentCode: '',
  extraCode2: '',
  dataDesc: '',
  dataStatus: 'F',
});
const after = async (read) => {
  const { row, appInfo } = props;
  if (row) {
    const { code, data } = await dictApi.get({
      topUnit: topUnit.value,
      catalogCode: row.catalogCode,
    });
    if (code === 0) {
      Object.assign(formData, data);
      Object.assign(fieldDesc, data?.fieldDesc);
      for (const key in fieldDesc) {
        if (typeof fieldDesc[key] !== 'string') {
          fieldDesc[key] = fieldDesc[key].value;
        }
      }
      const { dataDictionaries } = data;
      if (dataDictionaries && dataDictionaries.length) {
        reloadDetail(dataDictionaries);
      }
    }
  }
  read();
  appInfo && (formData.applicationId = appInfo.applicationId);
};
const download = async () => {
  window.open(
    dictApi.export({
      topUnit: topUnit.value,
      catalogCode: props.row.catalogCode,
    }),
  );
};
const importExcel = async ({ file }) => {
  if (!file) return;
  const formData = new FormData();
  formData.append('file', file);
  loading.value = true;
  try {
    const { code } = await dictApi.import({
      catalogCode: props.row.catalogCode,
      topUnit: topUnit.value,
      formData,
    });
    if (code === 0) {
      const { code: code2, data } = await dictApi.get({
        topUnit: topUnit.value,
        catalogCode: props.row.catalogCode,
      });
      if (code2 === 0 && data?.dataDictionaries?.length) {
        reloadDetail(data.dataDictionaries);
      }
      message.success('导入成功');
    }
  } finally {
    loading.value = false;
  }
};
const expandKeys = ref([]);
const reloadDetail = async (data) => {
  formData.dataDictionaries = buildTree(data, {
    key: 'dataCode',
    parentKey: 'parentCode',
    cb: (node, i) => {
      node.id = i + 1;
    },
  }).sort((a, b) => a.dataOrder - b.dataOrder);
  expandKeys.value = formData.dataDictionaries.map((m, i) => i + 1);
};
const setDetail = async (data, { id } = {}) => {
  const list = flatTree(formData.dataDictionaries);
  if (id) {
    const item = list.find((f) => id === f.id);
    if (item) {
      Object.assign(item, data);
    }
  } else {
    list.push(data);
  }
  reloadDetail(list);
};
const removeDetail = async ({ id }) => {
  const list = flatTree(formData.dataDictionaries);
  list.splice(list.indexOf(list.find((f) => f.id === id)), 1);
  reloadDetail(list);
};
const submit = async () => {
  await FormRef.value.Form.validateFields();
  loading.value = true;
  const { dataDictionaries } = formData;
  const desc = {};
  for (const key in fieldDesc) {
    desc[key] = { isUse: fieldDesc[key] ? 'T' : 'F', value: fieldDesc[key] || '' };
  }
  const form_data = {
    ...formData,
    fieldDesc: desc,
    dataDictionaries: flatTree(dataDictionaries),
  };
  const { code, data } = await (props.row ? dictApi.set(form_data) : dictApi.add(form_data));
  if (code === 0) {
    message.success('保存成功');
    emits('ok', data);
    return true;
  }
  loading.value = false;
};
const close = () => {
  FormRef.value?.Form.resetFields();
  formData.dataDictionaries = [];
  loading.value = false;
};
</script>

<style scoped lang="less">
.panel_div {
  flex: auto;
  display: flex;
  overflow: hidden;

  .title {
    margin-bottom: 10px;
  }

  .left {
    width: 350px;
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
