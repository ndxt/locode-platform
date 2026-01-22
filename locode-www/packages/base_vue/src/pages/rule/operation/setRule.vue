<template>
  <Modal :title="`${row ? '修改' : '新建'}校验规则`" :width="600" :after="after" :submit="submit" :close="close">
    <template #icon>
      <EditOutlined v-if="row" class="blue" />
      <a-button v-else class="green">新建</a-button>
    </template>
    <a-form ref="FormRef" class="inline_form" :model="formData" :rules="formRule" :disabled="loading"
      :labelCol="{ span: 6 }">
      <a-form-item v-if="row" label="编码">{{ formData.ruleId }} </a-form-item>
      <a-form-item v-else label="编码" name="ruleId">
        <a-input v-model:value="formData.ruleId" />
      </a-form-item>
      <a-form-item label="名称" name="ruleName">
        <a-input v-model:value="formData.ruleName" />
      </a-form-item>
      <a-form-item label="类别" name="ruleType">
        <DictSelect v-model:value="formData.ruleType" catalogCode="checkRuleType" />
      </a-form-item>
      <div class="paramDesc">
        <div class="title">参数描述
          <PlusOutlined class="green" @click="addParam" />
        </div>
        <template v-if="formData.paramsTemp.length">
          <div class="params" v-for="(v, i) in formData.paramsTemp" :key="i">
            <a-form-item label="名称" :name="['paramsTemp', i, 'name']" :rules="{ required: true, message: '请输入名称' }">
              <a-input v-model:value="v.name" size="small" />
            </a-form-item>
            <a-form-item label="类型" :name="['paramsTemp', i, 'type']" :rules="{ required: true, message: '请选择类型' }">
              <FieldTypeSelect v-model:value="v.type" size="small" />
            </a-form-item>
            <DeleteOutlined class="red" @click="removeParam(i)" />
          </div>
        </template>
        <Empty v-else />
      </div>
      <div style="width: 100%;">
        <a-form-item label="脚本" name="ruleFormula" :labelCol="{ span: 3 }">
          <SetExpression :row="formData" :params="formData.paramsTemp" @ok="changeFormula" />
        </a-form-item>
        <a-form-item label="不符合提示" name="faultMessage" :labelCol="{ span: 4 }">
          <a-input v-model:value="formData.faultMessage" />
        </a-form-item>
        <a-form-item label="说明" name="ruleDesc" :labelCol="{ span: 3 }">
          <a-textarea v-model:value="formData.ruleDesc" :rows="3" />
        </a-form-item>
      </div>
    </a-form>
  </Modal>
</template>

<script setup>
import { ref, reactive, watch } from 'vue'
import { message } from 'ant-design-vue'
import { ruleApi } from '@/api'
import { Modal, Empty, DictSelect, FieldTypeSelect } from '@/components'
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
const formRule = {
  ruleId: [{ required: true, message: '请输入编码' }],
  ruleName: [{ required: true, message: '请输入名称' }],
  ruleType: [{ required: true, message: '请选择类别' }],
  ruleFormula: [{ required: true, message: '请输入脚本' }],
  faultMessage: [{ required: true, message: '请输入不符合提示信息' }],
}
const after = read => {
  read()
  const { row } = props
  if (row) {
    Object.assign(formData, row)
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
const changeFormula = async val => {
  formData.ruleFormula = val
  await FormRef.value.validateFields(['ruleFormula'])
}
const submit = async () => {
  await FormRef.value.validate()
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
  const { code } = await (props.row ? ruleApi.set(formData) : ruleApi.add(formData))
  if (code === 0) {
    message.success('保存成功')
    emits('ok')
    return true
  }
  loading.value = false
}
const close = () => {
  FormRef.value?.resetFields()
  formData.paramsTemp = []
  loading.value = false
}

watch(() => formData.paramsTemp, value => {
  formData.ruleParamSum = value.length
})
</script>

<style scoped lang="less">
.paramDesc {
  width: 100%;
  margin-bottom: 15px;

  .anticon {
    cursor: pointer;
    font-size: 20px;
  }

  .title {
    display: flex;
    justify-content: space-between;
  }

  .params {
    display: flex;
    margin-top: 10px;

    .ant-form-item {
      margin: 0;
    }

    .anticon {
      height: 30px;
    }
  }
}
</style>
