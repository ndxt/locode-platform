<template>
  <Modal ref="ModalRef" :title="`${isEdit ? '修改' : '新建'}管理员`" :width="400" :after="after" :submit="submit"
    :close="close">
    <template #icon>
      <EditOutlined v-if="isEdit" class="blue" />
      <a-button v-else class="green">新建</a-button>
    </template>
    <Form ref="FormRef" :items="setAdminItem({ disabledAdmin: admins.map((m) => m.userCode), isEdit, formData })"
      :data="formData" :disabled="loading" :labelCol="{ span: 5 }" />
  </Modal>
</template>

<script setup>
import { ref, reactive } from 'vue';
import { message } from 'ant-design-vue';
import { tenantApi } from '@/api';
import { Modal, Form } from '@/components';
import { setAdminItem } from '../form_items';

const props = defineProps({
  row: Object,
  admins: Array,
  isEdit: Boolean,
});
const emits = defineEmits(['ok']);
const FormRef = ref(null);
const loading = ref(false);
const formData = reactive({});
const after = (read) => {
  const { row, isEdit } = props
  if (isEdit) {
    Object.assign(formData, row);
    formData.authParams && (formData.authParams = formData.authParams.split(','))
  } else {
    Object.assign(formData, { topUnit: row.topUnit, tenantName: row.tenantName, authParams: [] });
  }
  read();
};
const submit = async () => {
  await FormRef.value.Form.validateFields();
  loading.value = true;
  const submitData = {
    ...formData,
    groupId: props.row.topUnit,
    topUnit: props.row.topUnit,
    authParams: formData.roleCode === 'orgAdmin' ? formData.authParams?.join(',') : '',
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
  FormRef.value?.Form.resetFields()
  loading.value = false;
};
</script>
