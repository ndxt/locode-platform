<template>
  <Modal :title="`${row ? '修改' : '新建'}用户`" :after="after" :submit="submit" :close="close">
    <template #icon>
      <EditOutlined v-if="row" class="blue" />
      <a-button v-else class="green">新建</a-button>
    </template>
    <a-form ref="FormRef" class="inline_form" :model="formData" :rules="formRule" :disabled="loading"
      :labelCol="{ span: 8 }">
      <a-form-item label="机构名称">{{ formData.unitName }}</a-form-item>
      <a-form-item label="用户名" name="userCode">
        <UserSelect v-model="formData.userCode" :readonly="row" />
      </a-form-item>
      <a-form-item label="职务" name="userRank">
        <DictSelect v-model="formData.userRank" catalogCode="RT" />
      </a-form-item>
      <a-form-item label="岗位" name="userStation">
        <DictSelect v-model="formData.userStation" catalogCode="ST" />
      </a-form-item>
      <a-form-item label="关系" name="relType">
        <DictSelect v-model="formData.relType" catalogCode="UserUnitRelType" />
      </a-form-item>
      <a-form-item label="职级" name="postRank">
        <DictSelect v-model="formData.postRank" catalogCode="PR" />
      </a-form-item>
      <a-form-item label="排序" name="userOrder">
        <a-input-number v-model:value="formData.userOrder" min="1" />
      </a-form-item>
      <div style="width: 100%;">
        <a-form-item label="描述" name="rankMemo" :labelCol="{ span: 4 }">
          <a-textarea v-model:value="formData.rankMemo" :rows="4" />
        </a-form-item>
      </div>
    </a-form>
  </Modal>
</template>

<script setup>
import { ref, reactive } from 'vue'
import { message } from 'ant-design-vue'
import { Modal, DictSelect, UserSelect } from '@/components'
import { orgApi } from '@/api'

const props = defineProps({
  unit: Object,
  row: Object,
})
const emits = defineEmits(['ok'])
const FormRef = ref(null)
const loading = ref(false)
const formData = reactive({})
const formRule = {
  userCode: [{ required: true, message: '请选择用户' }],
  userRank: [{ required: true, message: '请选择职务' }],
  userStation: [{ required: true, message: '请选择岗位' }],
  relType: [{ required: true, message: '请选择关系' }],
}
const after = async read => {
  read()
  const { unit, row } = props
  if (row) {
    Object.assign(formData, row)
  } else {
    const { topUnit, unitCode, unitName } = unit
    Object.assign(formData, { topUnit, unitCode, unitName })
  }
}
const submit = async () => {
  await FormRef.value.validateFields()
  loading.value = true
  const { code } = await (props.row ? orgApi.setUnitUser(formData) : orgApi.addUnitUser(formData))
  if (code === 0) {
    message.success('保存成功')
    emits('ok')
    return true
  }
  loading.value = false
}
const close = () => {
  FormRef.value.resetFields()
  loading.value = false
}
</script>

<style scoped lang="less"></style>
