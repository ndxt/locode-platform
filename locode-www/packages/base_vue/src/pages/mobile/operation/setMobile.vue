<template>
  <Modal title="新建版本" :width="400" :after="after" :submit="submit" :close="close">
    <template #icon>
      <a-button class="green">新建</a-button>
    </template>
    <Form
      ref="FormRef"
      :items="setMobileItem({ uploadOk })"
      :data="formData"
      :disabled="loading"
      :labelCol="{ span: 5 }"
    />
  </Modal>
</template>

<script setup>
import { ref, reactive } from 'vue';
import { message } from 'ant-design-vue';
import { mobileApi } from '@/api';
import { Modal, Form } from '@/components';
import { setMobileItem } from '../form_items';

const props = defineProps({
  applicationId: String,
});
const emits = defineEmits(['ok']);
const FormRef = ref(null);
const loading = ref(false);
const formData = reactive({
  applicationId: props.applicationId,
  apkType: 'Android',
});
const after = async (read) => {
  formData.applicationId = props.applicationId;
  read();
};
const uploadOk = ({ fileId }) => (formData.apkFileId = fileId);
const submit = async () => {
  await FormRef.value.Form.validateFields();
  loading.value = true;
  const { code } = await mobileApi.add(formData);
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

<style scoped lang="less"></style>
