<template>
  <Modal
    ref="ModalRef"
    :title="titleText"
    :width="600"
    :after="after"
    :submit="isReadonly ? undefined : submit"
    :close="close"
  >
    <template #icon>
      <EyeOutlined v-if="isReadonly" class="blue" />
      <EditOutlined v-else-if="row" class="blue" />
      <a-button v-else class="green">新建</a-button>
    </template>
    <template v-if="isReadonly" #footer>
      <a-button @click="closeModal">关闭</a-button>
    </template>
    <Form
      ref="FormRef"
      class="inline_form"
      :items="currentItems"
      :data="formData"
      :disabled="loading || isReadonly"
      :labelCol="{ span: 8 }"
    >
      <template #ruleType>
        <DictSelect
          v-model:value="formData.ruleType"
          :readonly="isReadonly"
          catalogCode="RULE_TYPE"
        />
      </template>
    </Form>
    <div class="title">
      参数
      <PlusOutlined v-if="!isReadonly" class="green" @click="addParam" />
    </div>
    <template v-if="formData?.paramsTemp?.length">
      <div class="params" v-for="(v, i) in formData.paramsTemp" :key="i">
        <a-form-item label="名称" :name="['paramsTemp', i, 'name']" :labelCol="{ span: 6 }">
          <a-input v-model:value="v.name" size="small" :disabled="isReadonly" />
        </a-form-item>
        <a-form-item label="类型" :name="['paramsTemp', i, 'type']" :labelCol="{ span: 6 }">
          <DictSelect
            v-model:value="v.type"
            size="small"
            :readonly="isReadonly"
            catalogCode="fieldType"
          />
        </a-form-item>
        <DeleteOutlined v-if="!isReadonly" class="red" @click="removeParam(i)" />
      </div>
    </template>
    <Empty v-else class="center" />
    <Form
      class="inline_form"
      :items="currentScriptItems"
      :data="formData"
      :disabled="loading || isReadonly"
      :labelCol="{ span: 8 }"
    >
      <template #ruleFormula>
        <SetExpression
          v-if="!isReadonly"
          :value="formData.ruleFormula"
          :params="formData.paramsTemp"
          @ok="changeFormula"
        />
        <span v-else>{{ formData.ruleFormula }}</span>
      </template>
    </Form>
  </Modal>
</template>

<script setup>
import { ref, reactive, computed, watch } from 'vue';
import { useStore } from 'vuex';
import { message } from 'ant-design-vue';
import { ruleApi } from '@/api';
import { Modal, Form, Empty, DictSelect } from '@/components';
import {
  addRuleItem,
  setRuleItem,
  viewRuleItem,
  addScriptItem,
  setScriptItem,
  viewScriptItem,
} from '../form_items';
import SetExpression from './setExpression.vue';

const props = defineProps({
  row: Object,
  readonly: { type: Boolean, default: false },
});
const emits = defineEmits(['ok']);
const FormRef = ref(null);
const ModalRef = ref(null);
const store = useStore();
const topUnit = computed(() => store.getters.userInfo?.topUnit);
const isSystemTopUnit = computed(() => topUnit.value === 'system');
const loading = ref(false);
const isReadonly = computed(() => props.readonly);
const titleText = computed(() => {
  if (isReadonly.value) return '查看校验规则';
  return props.row ? '修改校验规则' : '新建校验规则';
});
const currentItems = computed(() => {
  if (isReadonly.value) return viewRuleItem;
  if (props.row) return setRuleItem;
  return addRuleItem({ isSystem: isSystemTopUnit.value });
});
const currentScriptItems = computed(() => {
  if (isReadonly.value) return viewScriptItem;
  return props.row ? setScriptItem : addScriptItem;
});
const formData = reactive({
  paramsTemp: [],
  ruleFormula: '',
});
const after = async (read) => {
  const { row } = props;
  if (row) {
    const { code, data } = await ruleApi.get(row.ruleId);
    if (code === 0) {
      Object.assign(formData, data);
      const { ruleParamDesc } = formData;
      if (ruleParamDesc) {
        typeof ruleParamDesc === 'string' && (formData.ruleParamDesc = JSON.parse(ruleParamDesc));
        for (const key in formData.ruleParamDesc) {
          const { name, type } = formData.ruleParamDesc[key];
          formData.paramsTemp.push({
            key,
            name,
            type,
          });
        }
      }
    }
  }
  read();
};
const addParam = () => {
  let i = formData.paramsTemp.length;
  i++;
  formData.paramsTemp.push({
    key: `param${i}`,
    name: '',
    type: '',
  });
};
const removeParam = (i) => formData.paramsTemp.splice(i, 1);
const changeFormula = async (value) => {
  formData.ruleFormula = value;
  await FormRef.value.Form.validateFields(['ruleFormula']);
};
const submit = async () => {
  await FormRef.value.Form.validate();
  loading.value = true;
  const { paramsTemp, ruleParamDesc = {} } = formData;
  if (paramsTemp.length) {
    paramsTemp.forEach((v) => {
      ruleParamDesc[v.key] = {
        name: v.name,
        type: v.type,
      };
    });
  }
  delete formData.paramsTemp;
  formData.topUnit = topUnit.value;
  const { code, data } = await (props.row ? ruleApi.set(formData) : ruleApi.add(formData));
  if (code === 0) {
    message.success('保存成功');
    emits('ok', data);
    return true;
  }
  loading.value = false;
};
const close = () => {
  FormRef.value?.Form.resetFields();
  formData.paramsTemp = [];
  loading.value = false;
};
const closeModal = () => {
  close();
  ModalRef.value?.cancel();
};

watch(
  () => formData.paramsTemp,
  (value) => {
    formData.ruleParamSum = value?.length || 0;
  },
);
</script>

<style scoped lang="less">
.anticon {
  cursor: pointer;
  font-size: 20px;
}

.title {
  display: flex;
  justify-content: space-between;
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
</style>
