<template>
  <Modal
    ref="ModalRef"
    :title="isEdit ? '修改管理员' : '新建管理员'"
    :width="400"
    :after="afterOpen"
    :submit="submit"
    :close="close"
  >
    <template #icon>
      <a-button class="green">新建</a-button>
    </template>
    <Form
      ref="FormRef"
      :items="currentItems"
      :data="formData"
      :disabled="loading"
      :labelCol="{ span: 5 }"
    >
      <template #authParams>
        <UnitSelect v-model:value="authParamsValue" tree-checkable :show-search="true" />
      </template>
    </Form>
  </Modal>
</template>

<script setup>
import { ref, reactive, computed, watch } from 'vue';
import { message } from 'ant-design-vue';
import { tenantApi } from '@/api';
import { Modal, Form, UnitSelect } from '@/components';
import { setAdminItem } from '../form_items';

const props = defineProps({
  row: Object,
  admins: Array,
});
const emits = defineEmits(['ok']);
const ModalRef = ref(null);
const FormRef = ref(null);
const loading = ref(false);
const formData = reactive({});
const authParamsValue = ref([]);
const isEdit = ref(false);
const editData = ref(null);

const currentItems = computed(() => {
  const items = setAdminItem({
    disabledAdmin: props.admins.map((m) => m.userCode),
    isEdit: isEdit.value,
  });
  if (formData.roleCode === 'orgAdmin') {
    const idx = items.findIndex((item) => item.key === 'authDesc');
    items.splice(idx, 0, { key: 'authParams', label: '部门' });
  }
  return items;
});

defineExpose({
  open: (row) => {
    editData.value = row || null;
    isEdit.value = !!row;
    Object.keys(formData).forEach((key) => delete formData[key]);
    if (row) {
      Object.assign(formData, { ...row });
      authParamsValue.value = parseAuthParams(row.authParams);
    } else {
      Object.assign(formData, { topUnit: props.row.topUnit, tenantName: props.row.tenantName });
      authParamsValue.value = [];
    }
    ModalRef.value?.open();
  },
});

watch(
  () => formData.roleCode,
  (val) => {
    if (val !== 'orgAdmin') {
      formData.authParams = '';
      authParamsValue.value = [];
    }
  },
);

const parseAuthParams = (value) => {
  if (!value) return [];
  return typeof value === 'string' ? value.split(',').filter(Boolean) : value;
};

const formatAuthParams = (value) => {
  if (!value || !value.length) return '';
  return Array.isArray(value) ? value.join(',') : value;
};

const afterOpen = (read) => {
  read();
};

const submit = async () => {
  await FormRef.value.Form.validateFields();
  loading.value = true;
  const submitData = {
    ...formData,
    groupId: props.row.topUnit,
    topUnit: props.row.topUnit,
    authParams: formData.roleCode === 'orgAdmin' ? formatAuthParams(authParamsValue.value) : '',
  };
  const { code } = await tenantApi.setAdmin(submitData);
  if (code === 0) {
    message.success('保存成功');
    emits('ok');
    return true;
  }
  loading.value = false;
};

const close = () => {
  Object.keys(formData).forEach((key) => delete formData[key]);
  authParamsValue.value = [];
  isEdit.value = false;
  loading.value = false;
};
</script>
