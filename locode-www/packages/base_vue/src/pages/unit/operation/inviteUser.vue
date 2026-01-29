<template>
  <Modal title="邀请用户" :width="300" :after="after" :submit="submit" :close="close">
    <template #icon>
      <a-tooltip title="邀请加入" placement="right">
        <UserAddOutlined class="orange" />
      </a-tooltip>
    </template>
    <Form ref="FormRef" :items="inviteUserItem" :data="formData" :disabled="loading" :labelCol="{ span: 5 }" />
  </Modal>
</template>

<script setup>
import { ref, reactive } from 'vue'
import { message } from 'ant-design-vue'
import { orgApi } from '@/api'
import { Modal, Form } from '@/components'
import { inviteUserItem } from '../form_items'

const props = defineProps({
  unit: Object,
  row: Object,
})
const emits = defineEmits(['ok'])
const FormRef = ref(null)
const formData = reactive({
  applyType: 'T',
})
const loading = ref(false)
const after = async read => {
  read()
  const { unit: { topUnit, unitCode, unitName }, row: { userCode, userName } } = props
  Object.assign(formData, { topUnit, unitCode, unitName, userCode, userName })
}
const submit = async () => {
  await FormRef.value.Form.validateFields()
  loading.value = true
  const { code, message: msg } = await orgApi.inviteUser(formData)
  if (code === 0) {
    message.success(msg || '邀请成功')
    emits('ok')
    return true
  }
  loading.value = false
}
const close = () => {
  FormRef.value?.Form.resetFields()
  loading.value = false
}
</script>

<style scoped lang="less"></style>
