<template>
  <Modal title="修改密码" :width="400" :after="after" :submit="submit" :close="close">
    <template #icon>
      <EditOutlined class="blue" />
    </template>
    <Form
      ref="FormRef"
      :items="setPasswordItem"
      :data="formData"
      :disabled="loading"
      :labelCol="{ span: 6 }"
    />
  </Modal>
</template>

<script setup>
import { ref, reactive, computed } from 'vue';
import { useStore } from 'vuex';
import { message } from 'ant-design-vue';
import { personalApi } from '@/api';
import { setSecret } from '@/utils';
import { Modal, Form } from '@/components';
import { setPasswordItem } from '../form_items';
import { EditOutlined } from '@ant-design/icons-vue';

const emits = defineEmits(['ok']);
const FormRef = ref(null);
const store = useStore();
const userInfo = computed(() => store.getters.userInfo);
const loading = ref(false);
const formData = reactive({});
const after = async (read) => {
  read();
  const { userName, loginName } = userInfo.value;
  Object.assign(formData, { userName, loginName });
};
const submit = async () => {
  await FormRef.value.Form.validateFields();
  loading.value = true;
  const { password, newPassword } = formData;
  const prefix = window.$AESLogin ? 'aescbc:' : 'encode:';
  const { code } = await personalApi.changePassword({
    username: userInfo.value.userCode,
    password: prefix + setSecret(password),
    newPassword: prefix + setSecret(newPassword),
  });
  if (code === 0) {
    message.loading('密码已变更，即将重新登录...', 3, () => {
      store.dispatch('logout');
    });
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
