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
    />
  </Modal>
</template>

<script setup>
import { ref, reactive, computed } from 'vue';
import { message } from 'ant-design-vue';
import { tenantApi } from '@/api';
import { Modal, Form } from '@/components';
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
const isEdit = computed(() => !!props.editRow);

const open = () => {
  if (isEdit.value) {
    Object.assign(formData, { ...props.editRow });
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
  loading.value = false;
};
</script>
