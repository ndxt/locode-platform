<template>
  <div style="margin-bottom: 10px">
    <a-dropdown-button class="orange" size="small" placement="top" @click="add({ key: 1 })"
      >新建
      <template #overlay>
        <a-menu @click="add">
          <a-menu-item key="5">新建5条字段</a-menu-item>
          <a-menu-item key="10">新建10条字段</a-menu-item>
          <a-menu-item key="15">新建15条字段</a-menu-item>
          <a-menu-item key="20">新建20条字段</a-menu-item>
        </a-menu>
      </template>
    </a-dropdown-button>
    <Modal title="从SQL导入字段" :width="800" :submit="addFromSql" :close="() => (sqlValue = '')">
      <template #icon>
        <a-button class="orange" size="small" style="margin-left: 10px">从SQL导入字段</a-button>
      </template>
      <MonacoEditor v-model:value="sqlValue" language="sql" />
    </Modal>
  </div>
  <Table
    id="design_field_table"
    ref="TableRef"
    :useOrder="false"
    column="resourceTableFieldColumn"
    :data="metaJson.columns"
  >
    <template #index="row">
      <a-form-item-rest>
        <a-input-number
          v-model:value="row.index"
          size="small"
          min="0"
          :controls="false"
          @blur="sort(row)"
          @pressEnter="sort(row)"
        />
      </a-form-item-rest>
    </template>
    <template #fieldLabelName="row">
      <a-form-item-rest>
        <a-input v-model:value="row.fieldLabelName" size="small" />
      </a-form-item-rest>
    </template>
    <template #columnName="row">
      <a-form-item-rest>
        <a-input v-model:value="row.columnName" size="small">
          <template #suffix>
            <TranslationOutlined
              v-if="!row.loading"
              class="blue"
              :class="{ ban: !row.fieldLabelName }"
              @click="translateEn(row)"
              style="margin: 0"
            />
            <LoadingOutlined v-else class="blue" style="margin: 0" />
          </template>
        </a-input>
      </a-form-item-rest>
    </template>
    <template #mandatory="row">
      <a-form-item-rest>
        <a-switch v-model:checked="row.mandatory" size="small" :disabled="row.primaryKey" />
      </a-form-item-rest>
    </template>
    <template #primaryKey="row">
      <a-form-item-rest>
        <a-switch
          v-model:checked="row.primaryKey"
          size="small"
          @change="() => row.primaryKey && (row.mandatory = true)"
        />
      </a-form-item-rest>
    </template>
    <template #fieldType="row">
      <a-form-item-rest>
        <DictSelect
          v-model:value="row.fieldType"
          :allowClear="false"
          catalogCode="FIELD_TYPE"
          size="small"
          style="width: 100%"
        />
      </a-form-item-rest>
    </template>
    <template #maxLength="row">
      <a-form-item-rest>
        <a-input-number
          v-model:value="row.maxLength"
          size="small"
          min="0"
          :controls="false"
          style="width: 100%"
        />
      </a-form-item-rest>
    </template>
    <template #scale="row">
      <a-form-item-rest>
        <a-input-number
          v-model:value="row.scale"
          size="small"
          min="0"
          :controls="false"
          style="width: 100%"
        />
      </a-form-item-rest>
    </template>
    <template #columnComment="row">
      <Modal title="字段描述" :width="400" :footer="null">
        <template #icon>
          <a-form-item-rest>
            <a-input v-model:value="row.columnComment" readonly size="small" />
          </a-form-item-rest>
        </template>
        <a-textarea v-model:value="row.columnComment" :rows="5" />
      </Modal>
    </template>
    <template #operation="row">
      <DeleteOutlined class="red" @click="remove(row)" />
    </template>
  </Table>
</template>

<script setup>
import { ref, computed, nextTick, onMounted } from 'vue';
import { useStore } from 'vuex';
import { message } from 'ant-design-vue';
import { tableApi } from '@/api';
import { translate, bottoming } from '@/utils';
import { Table, Modal, DictSelect, MonacoEditor } from '@/components';

const props = defineProps({
  formData: Object,
});
const emits = defineEmits(['ok']);
const TableRef = ref(null);
const store = useStore();
const topUnit = computed(() => store.getters.userInfo?.topUnit);
const metaJson = computed(() => props.formData.metadataJson || {});
const reload = async () => {
  await nextTick();
  TableRef.value.reload();
};
const translateEn = async (row) => {
  if (!row.fieldLabelName) return;
  row.loading = true;
  const en = await translate(row.fieldLabelName, topUnit.value);
  if (en) {
    row.columnName = en;
  }
  row.loading = false;
};
const sort = async ({ key, index, columnName }) => {
  const { columns } = metaJson.value;
  const item = columns.find((f) => f.columnName === columnName);
  if (key !== index) {
    index > key ? index++ : index--;
  }
  item.key = index;
  item.index = index;
  columns.sort((a, b) => a.index - b.index);
  reload();
};
const add = ({ key }) => {
  const { columns } = metaJson.value;
  for (let i = 0; i < key; i++) {
    columns.push({
      index: columns.length + 1,
      fieldType: 'string',
      maxLength: '32',
    });
  }
  reload();
  bottoming('design_field_table');
};
const remove = (row) => {
  const { columns } = metaJson.value;
  // columns.splice(columns.indexOf(columns.find(f => f.columnName === columnName)), 1)
  columns.splice(columns.indexOf(row), 1);
  reload();
};
const sqlValue = ref('');
const addFromSql = async () => {
  if (!sqlValue.value) {
    message.error('请输入SQL');
    return;
  }
  const { code, data } = await tableApi.updateFromSql({
    serviceId: props.formData.serviceId,
    metadataJson: {
      createSql: sqlValue.value,
      columns: metaJson.value.columns,
    },
  });
  if (code === 0) {
    metaJson.value.columns = data.metadataJson.columns;
    message.success('导入成功');
    reload();
    return true;
  }
};

onMounted(reload);
</script>

<style scoped lang="less"></style>
