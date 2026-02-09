<template>
  <Modal :title="`${row ? '修改' : '新建'}校验规则`" :width="600" :after="after" :submit="submit" :close="close">
    <template #icon>
      <EditOutlined v-if="row" class="blue" />
      <a-button v-else class="green">新建</a-button>
    </template>
    <Form ref="FormRef" class="inline_form" :items="row ? setRuleItem : addRuleItem" :data="formData"
      :disabled="loading" :labelCol="{ span: 6 }">
      <template #ruleFormula>
        <SetExpression :value="formData.ruleFormula" :params="formData.paramsTemp" @ok="changeFormula" />
      </template>
    </Form>
    <div class="title">参数描述
      <PlusOutlined class="green" @click="addParam" />
    </div>
    <template v-if="formData.paramsTemp.length">
      <div class="params" v-for="(v, i) in formData.paramsTemp" :key="i">
        <a-form-item label="名称" :name="['paramsTemp', i, 'name']" :labelCol="{ span: 6 }">
          <a-input v-model:value="v.name" size="small" />
        </a-form-item>
        <a-form-item label="类型" :name="['paramsTemp', i, 'type']" :labelCol="{ span: 6 }">
          <DictSelect v-model:value="v.type" size="small" catalogCode="FIELD_TYPE" />
        </a-form-item>
        <DeleteOutlined class="red" @click="removeParam(i)" />
      </div>
    </template>
    <Empty v-else class="center" />
  </Modal>
</template>

<script setup>
import { ref, reactive, watch } from 'vue'
import { message } from 'ant-design-vue'
import { ruleApi } from '@/api'
import { Modal, Form, Empty, DictSelect } from '@/components'
import { addRuleItem, setRuleItem } from '../form_items'
import SetExpression from './setExpression.vue'

const props = defineProps({
  row: Object,
})
const emits = defineEmits(['ok'])
const FormRef = ref(null)
const loading = ref(false)
const formData = reactive({
  paramsTemp: [],
  ruleFormula: '',
})
const after = async read => {
  const { row } = props
  if (row) {
    const { code, data } = await ruleApi.get(row.ruleId)
    read()
    if (code === 0) {
      Object.assign(formData, data)
      const { ruleParamDesc } = formData
      if (ruleParamDesc) {
        typeof ruleParamDesc === 'string' && (formData.ruleParamDesc = JSON.parse(ruleParamDesc))
        for (const key in formData.ruleParamDesc) {
          const { name, type } = formData.ruleParamDesc[key]
          formData.paramsTemp.push({
            key,
            name,
            type,
          })
        }
      }
    }
  }
  read()
}
const addParam = () => {
  let i = formData.paramsTemp.length
  i++
  formData.paramsTemp.push({
    key: `param${i}`,
    name: '',
    type: '',
  })
}
const removeParam = i => formData.paramsTemp.splice(i, 1)
const changeFormula = async value => {
  formData.ruleFormula = value
  await FormRef.value.Form.validateFields(['ruleFormula'])
}
const submit = async () => {
  await FormRef.value.Form.validate()
  loading.value = true
  const { paramsTemp, ruleParamDesc = {} } = formData
  if (paramsTemp.length) {
    paramsTemp.forEach(v => {
      ruleParamDesc[v.key] = {
        name: v.name,
        type: v.type,
      }
    })
  }
  delete formData.paramsTemp
  debugger
  const { code, data } = await (props.row ? ruleApi.set(formData) : ruleApi.add(formData))
  if (code === 0) {
    message.success('保存成功')
    emits('ok', data)
    return true
  }
  loading.value = false
}
const close = () => {
  FormRef.value?.Form.resetFields()
  formData.paramsTemp = []
  loading.value = false
}

watch(() => formData.paramsTemp, value => {
  formData.ruleParamSum = value.length
})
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

  &>* {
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
