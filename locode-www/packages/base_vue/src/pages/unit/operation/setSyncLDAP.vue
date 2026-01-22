<template>
  <Modal :title="`${row ? '修改' : '新建'}同步目录`" :width="700" :after="after" :submit="submit" :close="close">
    <template #icon>
      <EditOutlined v-if="row" class="blue" />
      <a-button v-else class="green">新建</a-button>
    </template>
    <a-form ref="FormRef" class="inline_form" :model="formData" :rules="formRule" :disabled="loading"
      :labelCol="{ span: 8 }">
      <a-form-item label="目录名称" name="name">
        <a-input v-model:value="formData.name" />
      </a-form-item>
      <a-form-item label="目录类型" name="type">
        <DictSelect v-model:value="formData.type" catalogCode="UserDirectoryType" />
      </a-form-item>
      <a-form-item label="姓名" name="user">
        <a-input v-model:value="formData.user" />
      </a-form-item>
      <a-form-item label="密码" name="userPwd">
        <a-input-password v-model:value="formData.userPwd" />
      </a-form-item>
      <a-form-item label="目录地址" name="url">
        <a-input v-model:value="formData.url" />
      </a-form-item>
      <a-form-item label="默认岗位" name="defaultStation">
        <DictSelect v-model:value="formData.defaultStation" catalogCode="ST" />
      </a-form-item>
      <a-form-item label="默认职务" name="defaultRank">
        <DictSelect v-model:value="formData.defaultRank" catalogCode="RT" />
      </a-form-item>
      <a-form-item label="默认角色" name="defaultUserRole">
        <RoleSelect v-model:value="formData.defaultUserRole" />
      </a-form-item>
      <div style="width: 100%;">
        <a-form-item label="扩展参数" name="searchBase" :labelCol="{ span: 4 }">
          <a-textarea v-model:value="formData.searchBase" :rows="10" />
        </a-form-item>
      </div>
    </a-form>
  </Modal>
</template>

<script setup>
import { ref, reactive } from 'vue'
import { message } from 'ant-design-vue'
import { Modal, DictSelect, RoleSelect } from '@/components'
import { ldapApi } from '@/api'

const props = defineProps({
  row: Object,
})
const emits = defineEmits(['ok'])
const FormRef = ref(null)
const loading = ref(false)
const formData = reactive({})
const formRule = {
  name: [{ required: true, message: '请输入目录名称' }],
  type: [{ required: true, message: '请选择目录类型' }],
}
const after = async read => {
  read()
  if (props.row) {
    Object.assign(formData, props.row)
  }
}
const submit = async () => {
  await FormRef.value.validateFields()
  loading.value = true
  const { code } = await (props.row ? ldapApi.setUnit(formData) : ldapApi.addUnit(formData))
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
