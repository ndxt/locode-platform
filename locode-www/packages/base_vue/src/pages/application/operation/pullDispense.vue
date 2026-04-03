<template>
  <Modal title="引入" :width="400" :after="after" :submit="submit" :close="close">
    <template #icon>
      <a-button class="orange">引入</a-button>
    </template>
    <Form
      ref="FormRef"
      :items="pullDispenseItem({ resourceType, disabledOption })"
      :data="formData"
      :disabled="loading"
      :labelCol="{ span: 4 }"
    />
  </Modal>
</template>

<script setup>
import { ref, reactive, computed } from 'vue';
import { useStore } from 'vuex';
import { message } from 'ant-design-vue';
import { appApi } from '@/api';
import { Modal, Form } from '@/components';
import { pullDispenseItem } from '../form_items';

const props = defineProps({
  app: Object,
  resourceType: String,
  disabledData: Array,
});
const emits = defineEmits(['ok']);
const FormRef = ref(null);
const store = useStore();
const topUnit = computed(() => store.getters.userInfo?.topUnit);
const loading = ref(false);
const formData = reactive({});
const disabledOption = computed(() => props.disabledData.map((m) => m.serviceId));
const after = (read) => {
  read();
  const { applicationId, appName } = props.app;
  Object.assign(formData, { applicationId, appName, resourceType: props.resourceType });
};
const submit = async () => {
  await FormRef.value.Form.validateFields();
  loading.value = true;
  const { applicationId, serviceId, resourceType } = formData;
  const { code } = await appApi.addDispense({
    topUnit: topUnit.value,
    applicationId,
    resourceId: serviceId,
    resourceType,
    associationType: 'W',
  });
  if (code === 0) {
    message.success('引入成功');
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
