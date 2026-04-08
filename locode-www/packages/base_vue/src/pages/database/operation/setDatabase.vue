<template>
  <Modal
    :title="`${row ? '修改' : '新建'}资源库`"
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
      :items="setDatabaseItem({ changeType })"
      :data="formData"
      :disabled="loading"
      :labelCol="{ span: 5 }"
    >
      <template #serviceUrl>
        <a-input v-model:value="formData.serviceUrl">
          <template #suffix>
            <SetUrl
              v-if="formData.serviceType === 'D'"
              @ok="(url) => (formData.serviceUrl = url)"
            />
            <span
              v-else-if="formData.serviceType === 'H'"
              class="blue"
              @click="setSoap"
              style="cursor: pointer"
              >设置为soap服务</span
            >
          </template>
        </a-input>
      </template>
    </Form>
    <div class="title">
      扩展属性
      <PlusOutlined class="green" @click="addParam" />
    </div>
    <template v-if="formData.paramsTemp.length">
      <div class="params" v-for="(v, i) in formData.paramsTemp" :key="i">
        <a-form-item label="Key" :name="['paramsTemp', i, 'key']" :labelCol="{ span: 4 }">
          <a-select
            v-model:value="v.key"
            size="small"
            :options="options"
            :fieldNames="{ value: 'dataCode', label: 'dataCode' }"
          />
        </a-form-item>
        <a-form-item label="Value" :name="['paramsTemp', i, 'value']" :labelCol="{ span: 5 }">
          <a-input v-model:value="v.value" size="small" />
        </a-form-item>
        <DeleteOutlined class="red" @click="removeParam(i)" />
      </div>
    </template>
    <Empty v-else class="center" />
    <a-button v-if="formData.serviceType === 'D'" class="orange" @click="test">链接测试</a-button>
  </Modal>
</template>

<script setup>
import { ref, reactive, computed } from 'vue';
import { useStore } from 'vuex';
import { message } from 'ant-design-vue';
import { serviceApi } from '@/api';
import { Modal, Form, Empty } from '@/components';
import { setDatabaseItem } from '../form_items';
import SetUrl from './setUrl.vue';

const props = defineProps({
  row: Object,
});
const emits = defineEmits(['ok']);
const FormRef = ref(null);
const store = useStore();
const topUnit = computed(() => store.getters.userInfo?.topUnit);
const loading = ref(false);
const options = ref([]);
const formData = reactive({
  topUnit: topUnit.value,
  extProps: {},
  paramsTemp: [],
});
const after = async (read) => {
  const { row } = props;
  if (row) {
    const { code, data } = await serviceApi.get(row.serviceId);
    if (code === 0) {
      Object.assign(formData, data);
      const { extProps } = formData;
      if (Object.keys(extProps || {})?.length) {
        for (const key in extProps) {
          formData.paramsTemp.push({
            key,
            value: extProps[key],
          });
        }
      }
    }
  }
  read();
};
const changeType = async (value) => {
  formData.paramsTemp = [];
  // const { code, data } = await dictApi.getDetail({ type: value })
  // if (code === 0) {
  //   options.value = data
  // }
};
const setSoap = async () => {
  await FormRef.value.Form.validateFields(['serviceUrl']);
  const { code, data } = await serviceApi.soap({ url: formData.serviceUrl });
  if (code === 0) {
    const item = formData.paramsTemp.find((f) => f.key === 'soapNameSpace');
    if (item) {
      Object.assign(item, data);
    } else {
      addParam({
        key: 'soapNameSpace',
        value: data,
      });
    }
  }
};
const addParam = ({ key = '', value = '' }) => formData.paramsTemp.push({ key, value });
const removeParam = (i) => formData.paramsTemp.splice(i, 1);
const getParams = () => {
  const data = { ...formData };
  const { paramsTemp } = data;
  if (paramsTemp.length) {
    paramsTemp.forEach(({ key, value }) => {
      data.extProps[key] = value;
    });
  }
  delete data.paramsTemp;
  return data;
};
const test = async () => {
  await FormRef.value.Form.validate();
  loading.value = true;
  const params = getParams();
  const { code, message: msg } = await serviceApi.test(params);
  if (code === 0) {
    message.success(msg || '测试成功');
  }
  loading.value = false;
};
const submit = async () => {
  await FormRef.value.Form.validate();
  loading.value = true;
  const params = getParams();
  const { code, data } = await (props.row ? serviceApi.set(params) : serviceApi.add(params));
  if (code === 0) {
    message.success('保存成功');
    emits('ok', data);
    return true;
  }
  loading.value = false;
};
const close = () => {
  FormRef.value?.Form.resetFields();
  formData.extProps = {};
  formData.paramsTemp = [];
  loading.value = false;
};
</script>

<style scoped lang="less">
:deep(.ant-form-item-label) {
  min-width: 67px;
}

.title {
  width: 100%;
  display: flex;
  margin-bottom: 10px;
  align-items: center;
  justify-content: space-between;

  .anticon {
    cursor: pointer;
    font-size: 20px;
  }
}

.params {
  width: 100%;
  display: flex;

  .ant-form-item {
    margin: 0;
  }

  & > * {
    flex: 1;
  }

  .anticon {
    cursor: pointer;
    font-size: 20px;
    flex: none;
    margin-left: 10px;
  }
}

.orange {
  position: absolute;
  bottom: 20px;
  right: 170px;
}
</style>
