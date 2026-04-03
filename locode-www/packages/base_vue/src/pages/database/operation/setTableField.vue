<template>
  <Modal
    :title="`${useBatch ? '批量' : ''}${row ? '修改' : '新建'}表字段`"
    :width="500"
    :after="after"
    :submit="submit"
    :close="close"
  >
    <template #icon>
      <a-tooltip v-if="useBatch" title="这是一个重构操作" placement="right">
        <div style="width: 75px; padding: 5px 10px">新建表字段</div>
      </a-tooltip>
      <template v-else>
        <EditOutlined v-if="row" class="blue" />
        <a-button v-else class="green">新建</a-button>
      </template>
    </template>
    <Form
      ref="FormRef"
      class="inline_form"
      :items="row ? setTableFieldItem : addTableFieldItem({ useBatch })"
      :data="formData"
      :disabled="loading"
      :labelCol="{ span: 6 }"
    >
      <template #tables>
        <template v-if="useBatch">
          <ul v-if="tables.length">
            <li v-for="v in tables">{{ v.tableName }}（{{ v.tableLabelName }}）</li>
          </ul>
          <div v-else>全部表</div>
        </template>
      </template>
      <template #columnName>
        <a-input v-model:value="formData.columnName">
          <template #suffix>
            <TranslationOutlined
              v-if="!translateLoading"
              class="blue"
              :class="{ ban: !formData.fieldLabelName }"
              @click="translateEn"
              style="font-size: 20px"
            />
            <LoadingOutlined v-else class="blue" style="font-size: 20px" />
          </template>
        </a-input>
      </template>
    </Form>
  </Modal>
</template>

<script setup>
import { ref, reactive, computed } from 'vue';
import { useStore } from 'vuex';
import { message } from 'ant-design-vue';
import { metaApi } from '@/api';
import { translate } from '@/utils';
import { Modal, Form } from '@/components';
import { addTableFieldItem, setTableFieldItem } from '../form_items';

const props = defineProps({
  database: Object,
  row: Object,
  columns: Array,
  useBatch: Boolean,
  tables: Array,
});
const emits = defineEmits(['ok']);
const FormRef = ref(null);
const store = useStore();
const topUnit = computed(() => store.getters.userInfo?.topUnit);
const loading = ref(false);
const translateLoading = ref(false);
const formData = reactive({});
const after = (read) => {
  read();
  const { database, row, useBatch, tables } = props;
  const { serviceId, serviceName } = database;
  Object.assign(formData, { serviceId, serviceName });
  if (useBatch) {
    Object.assign(formData, {
      filterType: tables.length ? 'select' : 'database',
      tableIds: tables.map((m) => m.tableId),
    });
  } else {
    if (row) {
      Object.assign(formData, row);
    }
  }
};
const translateEn = async () => {
  if (!formData.fieldLabelName) return;
  translateLoading.value = true;
  const en = await translate(formData.fieldLabelName, topUnit.value);
  if (en) {
    formData.columnName = en;
    await FormRef.value.Form.validateFields(['columnName']);
  }
  translateLoading.value = false;
};
const submit = async () => {
  const { row, columns, useBatch } = props;
  const { serviceId: databaseId, filterType, tableIds, columnName } = formData;
  if (useBatch) {
    await FormRef.value.Form.validateFields();
    loading.value = true;
    const { code } = await metaApi.batchTableColumn({
      filter: { databaseId, filterType, tableIds },
      props: formData,
    });
    if (code === 0) {
      message.success('保存成功');
      emits('ok');
      return true;
    }
    loading.value = false;
  } else {
    if (!row) {
      const name = columnName.toUpperCase();
      const item = columns?.find((f) => f.columnName === name);
      if (item) {
        message.error(`${name} 已存在`);
        return;
      }
    }
    await FormRef.value.Form.validateFields();
    emits('ok', { ...formData });
    return true;
  }
};
const close = () => {
  FormRef.value?.Form.resetFields();
  loading.value = false;
};
</script>

<style scoped lang="less">
ul {
  max-height: 300px;
  overflow: hidden auto;
  font-size: 12px;
}
</style>
