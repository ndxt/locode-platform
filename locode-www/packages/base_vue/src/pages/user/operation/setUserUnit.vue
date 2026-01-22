<template>
  <Modal :title="`${row ? '修改' : '新建'}用户机构`" :after="after" :submit="submit" :close="close">
    <template #icon>
      <EditOutlined v-if="row" class="blue" />
      <a-button v-else class="green">新建</a-button>
    </template>
    <a-form ref="FormRef" class="inline_form" :model="formData" :rules="formRule" :disabled="loading"
      :labelCol="{ span: 8 }">
      <a-form-item label="姓名">{{ formData.userName }}</a-form-item>
      <a-form-item v-if="row" label="机构">{{ formData.unitName }}</a-form-item>
      <a-form-item v-else label="机构" name="unitCode">
        <UnitSelect v-model:value="formData.unitCode" />
      </a-form-item>
      <a-form-item label="岗位" name="userStation">
        <DictSelect v-model:value="formData.userStation" catalogCode="ST" />
      </a-form-item>
      <a-form-item label="职务" name="userRank">
        <DictSelect v-model:value="formData.userRank" catalogCode="RT" />
      </a-form-item>
      <a-form-item label="职级" name="postRank">
        <DictSelect v-model:value="formData.postRank" catalogCode="PR" />
      </a-form-item>
      <a-form-item label="关系" name="relType">
        <DictSelect v-model:value="formData.relType" catalogCode="UserUnitRelType" />
      </a-form-item>
      <a-form-item label="排序" name="userOrder">
        <a-input-number v-model:value="formData.userOrder" min="1" />
      </a-form-item>
      <div style="width: 100%;">
        <a-form-item label="描述" name="rankMemo" :labelCol="{ span: 4 }">
          <a-textarea v-model:value="formData.rankMemo" :rows="3" />
        </a-form-item>
      </div>
    </a-form>
  </Modal>
</template>

<script setup>
import { ref, reactive } from 'vue'
import { message } from 'ant-design-vue'
import { Modal, UnitSelect, DictSelect } from '@/components'
import { orgApi } from '@/api'

const props = defineProps({
  user: Object,
  row: Object,
})
const emits = defineEmits(['ok'])
const FormRef = ref(null)
const loading = ref(false)
const formData = reactive({})
const formRule = {
  unitCode: [{ required: true, message: '请选择机构' }],
  userRank: [{ required: true, message: '请选择职务' }],
  userStation: [{ required: true, message: '请选择岗位' }],
  relType: [{ required: true, message: '请选择关系' }],
}
const after = async read => {
  read()
  const { user, row } = props
  if (row) {
    Object.assign(formData, row)
  } else {
    const { topUnit, userCode, userName } = user
    Object.assign(formData, { topUnit, userCode, userName })
  }
}
const submit = async () => {
  await FormRef.value.validateFields()
  loading.value = true
  const { code } = await (props.row ? orgApi.setUserUnit(formData) : orgApi.addUserUnit(formData))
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
