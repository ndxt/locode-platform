<template>
  <Modal :title="`${row ? '修改' : '新建'}字典明细`" :width="600" :after="after" :submit="submit" :close="close">
    <template #icon>
      <PlusOutlined v-if="icon" class="green" />
      <EditOutlined v-else-if="row" class="blue" />
      <a-button v-else class="green">新建</a-button>
    </template>
    <a-form ref="FormRef" class="inline_form" :model="formData" :rules="formRule" :labelCol="{ span: 8 }">
      <a-form-item label="编码" name="dataCode">
        <a-input v-model:value="formData.dataCode" />
      </a-form-item>
      <a-form-item label="名称" name="dataValue">
        <a-input v-model:value="formData.dataValue" />
      </a-form-item>
      <a-form-item label="排序" name="dataOrder">
        <a-input-number v-model:value="formData.dataOrder" min="1" />
      </a-form-item>
      <a-form-item label="附加代码" name="parentCode">
        <a-input v-model:value="formData.parentCode" />
      </a-form-item>
      <a-form-item label="附加代码2" name="extraCode2">
        <a-input v-model:value="formData.extraCode2" />
      </a-form-item>
      <div style="width: 100%;">
        <a-form-item label="备注" name="dataDesc" :labelCol="{ span: 4 }">
          <a-textarea v-model:value="formData.dataDesc" :rows="3" />
        </a-form-item>
      </div>
      <a-form-item label="启用" name="dataStatus">
        <a-switch v-model:checked="formData.dataStatus" checkedValue="T" unCheckedValue="F" />
      </a-form-item>
    </a-form>
  </Modal>
</template>

<script setup>
import { ref, reactive } from 'vue'
import { message } from 'ant-design-vue'
import { Modal } from '@/components'

const props = defineProps({
  row: Object,
  icon: Boolean,
})
const emits = defineEmits(['ok'])
const FormRef = ref(null)
const formData = reactive({
  dataStatus: 'T',
})
const formRule = {
  dataCode: [{ required: true, message: '请输入编码' }],
  dataValue: [{ required: true, message: '请输入名称' }],
}
const after = read => {
  read()
  const { row } = props
  if (row) {
    Object.assign(formData, row)
  }
}
const submit = async () => {
  await FormRef.value.validateFields()
  emits('ok', { ...formData })
  message.success('保存成功')
  return true
}
const close = () => {
  FormRef.value.resetFields()
}
</script>

<style scoped lang="less"></style>
