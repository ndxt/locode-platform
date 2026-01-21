<template>
  <Modal :title="`${row ? '修改' : '新建'}版本`" :width="400" :after="after" :submit="submit" :close="close">
    <template #icon>
      <EditOutlined v-if="row" class="blue" />
      <a-button v-else class="green">新建</a-button>
    </template>
    <a-form ref="FormRef" :model="formData" :rules="formRule" :disabled="loading" :labelCol="{ span: 5 }">
      <a-form-item label="所属APP" name="ownApp">
        <a-input v-model:value="formData.ownApp" />
      </a-form-item>
      <a-form-item label="版本号" name="versionId">
        <a-input v-model:value="formData.versionId" />
      </a-form-item>
      <a-form-item label="类型" name="appType">
        <a-radio-group v-model:value="formData.appType">
          <a-radio value="Android">Android</a-radio>
          <a-radio value="IOS">IOS</a-radio>
        </a-radio-group>
      </a-form-item>
      <a-form-item label="安装包" name="fileId">
        <Upload applicationId="locode" path="static" :ok="file => Object.assign(formData, file)" />
      </a-form-item>
      <a-form-item label="描述" name="versionDes">
        <a-textarea v-model:value="formData.versionDes" :rows="3" />
      </a-form-item>
    </a-form>
  </Modal>
</template>

<script setup>
import { ref, reactive } from 'vue'
import { message } from 'ant-design-vue'
import { mobileApi } from '@/api'
import { Modal, Upload } from '@/components'

const props = defineProps({
  row: Object,
})
const emits = defineEmits(['ok'])
const FormRef = ref(null)
const loading = ref(false)
const formData = reactive({
  appType: 'Android',
})
const formRule = {
  ownApp: [{ required: true, message: '请输入所属APP' }],
  versionId: [{ required: true, message: '请输入版本号' }],
  appType: [{ required: true, message: '请选择设备类型' }],
}
const after = async read => {
  const { row } = props
  if (row) {
    const { code, data } = await mobileApi.get(row.id)
    if (code === 0) {
      Object.assign(formData, data)
    }
    // list.value = [{ name: res.data.data.fileName }]
  }
  read()
}
const submit = async () => {
  await FormRef.value.validateFields()
  loading.value = true
  const { code } = await (props.row ? mobileApi.set(formData) : mobileApi.add(formData))
  if (code === 0) {
    message.success('保存成功')
    emits('ok')
    return true
  }
  loading.value = false
}
const close = () => {
  FormRef.value?.resetFields()
  loading.value = false
}
</script>

<style scoped lang="less"></style>
