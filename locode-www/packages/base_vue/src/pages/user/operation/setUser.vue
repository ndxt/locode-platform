<template>
  <Modal :title="`${row ? '修改' : '新建'}用户`" :after="after" :submit="submit" :close="close">
    <template #icon>
      <EditOutlined v-if="row" class="blue" />
      <a-button v-else class="green">新建</a-button>
    </template>
    <Form
      ref="FormRef"
      class="inline_form"
      :items="row ? getUserSetItem(formData.userWord) : addUserItem"
      :data="formData"
      :disabled="loading"
      :labelCol="{ span: 8 }"
    >
      <template #newPassword>
        <a-input v-model:value="formData.newPassword">
          <template #suffix>
            <ReloadOutlined
              @click="formData.newPassword = getRandomString()"
              style="font-size: 18px"
            />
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
import { userApi } from '@/api';
import { getRandomString } from '@/utils';
import { Modal, Form } from '@/components';
import { addUserItem, getUserSetItem } from '../form_items';

const props = defineProps({
  row: Object,
});
const emits = defineEmits(['ok']);
const FormRef = ref(null);
const store = useStore();
const topUnit = computed(() => store.getters.userInfo?.topUnit);
const loading = ref(false);
const formData = reactive({
  topUnit: topUnit.value,
  userStatus: 'T',
});
const after = async (read) => {
  const { row } = props;
  if (row) {
    const { code, data } = await userApi.get({
      topUnit: topUnit.value,
      userCode: row.userCode,
    });
    if (code === 0) {
      Object.assign(formData, data);
    }
  } else {
    formData.newPassword = getRandomString();
  }
  read();
};
const submit = async () => {
  await FormRef.value.Form.validateFields();
  loading.value = true;
  const { code } = await (props.row ? userApi.update(formData) : userApi.create(formData));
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
