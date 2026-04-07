<template>
  <Modal ref="ModalRef" title="修改基本信息" :after="after" :submit="submit" :close="close">
    <Form
      ref="FormRef"
      class="inline_form"
      :items="setInfoItem({ disabledDate })"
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
import dayjs from 'dayjs';
import { personalApi } from '@/api';
import { Modal, Form } from '@/components';
import { setInfoItem } from '../form_items';

import { EditOutlined } from '@ant-design/icons-vue';

const emits = defineEmits(['ok']);
const ModalRef = ref(null);
const FormRef = ref(null);
const store = useStore();
const userInfo = computed(() => store.getters.userInfo);
const loading = ref(false);
const formData = reactive({});
const after = async (read) => {
  read();
  Object.assign(formData, {
    ...userInfo.value,
    userBirthday: dayjs(userInfo.value.userBirthday),
  });
};
const disabledDate = (c) => c && c >= dayjs().endOf('day');
const submit = async () => {
  await FormRef.value.Form.validateFields();
  loading.value = true;
  const { userCode, userName, userSex, userDesc } = formData;
  const { code } = await personalApi.updateSelf({
    userCode,
    userName,
    userSex,
    userDesc,
    avatarImage: userInfo.value.avatarImage,
    userBirthday: dayjs(formData.userBirthday).format('YYYY-MM-DD'),
  });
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
defineExpose({ open: () => ModalRef.value?.open() });
</script>

<style scoped lang="less"></style>
