<template>
  <Modal :title="`${row ? '修改' : '新建'}同步目录`" :width="700" :after="after" :submit="submit" :close="close">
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
    >
      <template #extProps>
        <Codemirror v-model:value="formData.extProps" :options="cmOptions" :height="200" border />
      </template>
    </Form>
  </Modal>
</template>

<script setup>
import { ref, reactive, computed } from 'vue';
import { useStore } from 'vuex';
import { message } from 'ant-design-vue';
import { ldapApi } from '@/api';
import { Modal, Form } from '@/components';
import { setSyncLDAPItem } from '../form_items';
import Codemirror from 'codemirror-editor-vue3';
import 'codemirror/lib/codemirror.css';
import 'codemirror/mode/javascript/javascript.js';
import 'codemirror/addon/selection/active-line';
import 'codemirror/theme/idea.css';

const props = defineProps({
  row: Object,
});
const emits = defineEmits(['ok']);
const FormRef = ref(null);
const store = useStore()
const topUnit = computed(() => store.getters.userInfo?.topUnit)
const loading = ref(false);
const formData = reactive({});
const cmOptions = {
  mode: 'application/json',
  theme: 'idea',
  lineNumbers: true,
  smartIndent: true,
  indentUnit: 2,
  styleActiveLine: true,
  lineWrapping: true,
};
const after = async (read) => {
  read();
  if (props.row) {
    const row = { ...props.row };
    if (row.extProps && typeof row.extProps === 'object') {
      row.extProps = JSON.stringify(row.extProps, null, 2);
    }
    Object.assign(formData, row);
  } else {
    formData.topUnit = topUnit.value;
  }
};
const submit = async () => {
  await FormRef.value.Form.validateFields();
  loading.value = true;
  const data = { ...formData };
  if (data.extProps && typeof data.extProps === 'string') {
    try {
      data.extProps = JSON.parse(data.extProps);
    } catch (e) {}
  }
  const { code } = await (props.row ? ldapApi.set(data) : ldapApi.add(data));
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
