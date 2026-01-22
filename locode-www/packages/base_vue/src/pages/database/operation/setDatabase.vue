<template>
  <Modal :title="`${row ? '修改' : '新建'}资源库`" :width="700" :after="after" :submit="submit" :close="close">
    <template #icon>
      <EditOutlined v-if="row" class="blue" />
      <a-button v-else class="green">新建</a-button>
    </template>
    <a-form ref="FormRef" class="inline_form" :model="formData" :rules="formRule" :disabled="loading"
      :labelCol="{ span: 5 }">
      <a-form-item label="类型" name="sourceType">
        <DictSelect v-model:value="formData.sourceType" catalogCode="DATABASE_CATEGORY" @change="changeType" />
      </a-form-item>
      <a-form-item label="名称" name="databaseName">
        <a-input v-model:value="formData.databaseName" />
      </a-form-item>
      <div style="width: 100%;">
        <a-form-item label="URL" name="databaseUrl" :labelCol="{ span: 2 }">
          <a-input v-model:value="formData.databaseUrl">
            <template #suffix>
              <SetUrl v-if="formData.sourceType === 'D'" @ok="url => formData.databaseUrl = url" />
              <span v-else-if="formData.sourceType === 'H'" class="blue" @click="setSoap"
                style="cursor: pointer;">设置为soap服务</span>
            </template>
          </a-input>
        </a-form-item>
      </div>
      <a-form-item label="用户" name="username">
        <a-input v-model:value="formData.username" />
      </a-form-item>
      <a-form-item label="密码" name="password">
        <a-input-password v-model:value="formData.password" />
      </a-form-item>
      <div style="width: 100%;">
        <a-form-item label="描述" name="databaseDesc" :labelCol="{ span: 2 }">
          <a-textarea v-model:value="formData.databaseDesc" />
        </a-form-item>
      </div>
      <div class="title">扩展属性
        <PlusOutlined class="green" @click="addParam" />
      </div>
      <template v-if="formData.paramsTemp.length">
        <div class="params" v-for="(v, i) in formData.paramsTemp" :key="i">
          <a-form-item label="Key" :name="['paramsTemp', i, 'key']" :labelCol="{ span: 4 }">
            <a-select v-model:value="v.key" size="small" :options="options"
              :fieldNames="{ value: 'dataCode', label: 'dataCode' }" />
          </a-form-item>
          <a-form-item label="Value" :name="['paramsTemp', i, 'value']" :labelCol="{ span: 5 }">
            <a-input v-model:value="v.value" size="small" />
          </a-form-item>
          <DeleteOutlined class="red" @click="removeParam(i)" />
        </div>
      </template>
      <Empty v-else class="center" />
      <a-button v-if="formData.sourceType === 'D'" class="purple" @click="test">链接测试</a-button>
    </a-form>
  </Modal>
</template>

<script setup>
import { ref, reactive } from 'vue'
import { useStore } from 'vuex'
import { message } from 'ant-design-vue'
import { dictApi } from '@/api'
import { Modal, DictSelect, Empty } from '@/components'
import SetUrl from './setUrl.vue'

const props = defineProps({
  row: Object,
})
const emits = defineEmits(['ok'])
const FormRef = ref(null)
const store = useStore()
const { DATABASE_CATEGORY } = store.state.config
const loading = ref(false)
const options = ref([])
const formData = reactive({
  paramsTemp: [],
})
const formRule = {
  sourceType: [{ required: true, message: '请选择类型' }],
  databaseUrl: [{ required: true, message: '请输入URL' }],
  databaseName: [{ required: true, message: '请输入名称' }],
}
const after = async read => {
  read()
  const { row } = props
  if (row) {
    Object.assign(formData, row)
    const { extProps } = formData
    if (Object.keys(extProps)?.length) {
      for (const key in formData.extProps) {
        formData.paramsTemp.push({
          key,
          value: formData.extProps[key],
        })
      }
    }
  }
}
const changeType = async value => {
  formData.paramsTemp = []
  const property = DATABASE_CATEGORY.find(f => f.value === value)?.property
  const { code, data } = await dictApi.getDatabaseType(property)
  if (code === 0) {
    options.value = data
  }
}
const setSoap = async () => {
  await FormRef.value.validateFields(['databaseUrl'])
  const { code, data } = await dictApi.soapNameSpace(formData.databaseUrl)
  if (code === 0) {
    const item = formData.paramsTemp.find(f => f.key === 'soapNameSpace')
    if (item) {
      Object.assign(item, data)
    } else {
      addParam({
        key: 'soapNameSpace',
        value: data,
      })
    }
  }
}
const addParam = ({ key = '', value = '' }) => formData.paramsTemp.push({ key, value })
const removeParam = i => formData.paramsTemp.splice(i, 1)
const getParams = () => {
  const data = { ...formData }
  const { paramsTemp, extProps = {} } = data
  if (paramsTemp.length) {
    paramsTemp.forEach(v => {
      extProps[v.key] = v
    })
  }
  delete data.paramsTemp
  return data
}
const test = async () => {
  await FormRef.value.validate()
  loading.value = true
  const params = getParams()
  const { data } = await dictApi.testConnect(params)
  message.success(data)
  loading.value = false
}
const submit = async () => {
  await FormRef.value.validate()
  loading.value = true
  const params = getParams()
  const { code } = await (props.row ? dictApi.set(params) : dictApi.add(params))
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
</script>

<style scoped lang="less">
:deep(.ant-form-item-label) {
  min-width: 67px;
}

.title {
  width: 100%;
  display: flex;
  margin-bottom: 10px;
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

.purple {
  position: absolute;
  bottom: 20px;
  right: 170px;
}
</style>