<template>
  <Modal
    :title="`${row ? '修改' : '新建'}同步目录`"
    :width="700"
    :after="after"
    :submit="submit"
    :close="close"
  >
    <template #icon>
      <EditOutlined v-if="row" class="blue" />
      <a-button v-else class="green">新建</a-button>
    </template>
    <Form
      ref="FormRef"
      class="inline_form"
      :items="setSyncLDAPItem"
      :data="formData"
      :disabled="loading"
      :labelCol="{ span: 8 }"
    />
  </Modal>
</template>

<script setup>
import { ref, reactive } from 'vue';
import { message } from 'ant-design-vue';
import { ldapApi } from '@/api';
import { getCache } from '@/utils';
import { Modal, Form } from '@/components';
import { setSyncLDAPItem } from '../form_items';

const props = defineProps({
  row: Object,
});
const emits = defineEmits(['ok']);
const FormRef = ref(null);
const userInfo = getCache('userInfo');
const loading = ref(false);
const formData = reactive({});
const after = async (read) => {
  read();
  if (props.row) {
    Object.assign(formData, props.row);
  } else {
    formData.topUnit = userInfo.topUnit;
  }
};
const submit = async () => {
  await FormRef.value.Form.validateFields();
  loading.value = true;
  const { code } = await (props.row ? ldapApi.set(formData) : ldapApi.add(formData));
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
