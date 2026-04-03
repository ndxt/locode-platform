<template>
  <Modal
    :title="isEdit ? '修改管理员' : '新建管理员'"
    :width="400"
    :after="after"
    :submit="submit"
    :close="close"
  >
    <template #icon>
      <a-button class="green" @click="open">{{ isEdit ? '修改' : '新建' }}</a-button>
    </template>
    <Form
      ref="FormRef"
      :items="setAdminItem({ disabledAdmin: admins.map((m) => m.userCode), isEdit })"
      :data="formData"
      :disabled="loading"
      :labelCol="{ span: 5 }"
    >
      <template #authParams>
        <a-form-item v-if="formData.roleCode === 'orgAdmin'" label="部门" name="authParams">
          <UnitSelect v-model:value="authParamsValue" mode="multiple" />
        </a-form-item>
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
  editRow: Object,
});
const emits = defineEmits(['ok']);
const FormRef = ref(null);
const loading = ref(false);
const formData = reactive({});
const authParamsValue = ref([]);
const isEdit = computed(() => !!props.editRow);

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

const open = () => {
  if (isEdit.value) {
    Object.assign(formData, { ...props.editRow });
    authParamsValue.value = parseAuthParams(props.editRow.authParams);
  }
};

const after = (read) => {
  read();
  const { topUnit, tenantName } = props.row;
  if (!isEdit.value) {
    Object.assign(formData, { topUnit, tenantName });
  }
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
  FormRef.value?.Form.resetFields();
  authParamsValue.value = [];
  loading.value = false;
};
</script>
