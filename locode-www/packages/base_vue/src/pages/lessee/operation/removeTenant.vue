<template>
  <Modal title="注销租户" :width="400" :after="after" :submit="submit" :close="close">
    <template #icon>
      <a-button class="red">注销租户</a-button>
    </template>
    <a-alert showIcon message="注销当前租户" description="一旦注销租户成功，就无法挽回，请确认是否进行注销操作？" type="error"
      style="margin-bottom: 20px;">
      <template #icon>
        <ExclamationCircleOutlined />
      </template>
    </a-alert>
    <Form ref="FormRef" :items="removeTenantItem" :data="formData" :disabled="loading" :labelCol="{ span: 6 }" />
  </Modal>
</template>

<script setup>
import { ref, reactive } from 'vue'
import { useStore } from 'vuex'
import { message } from 'ant-design-vue'
import { tenantApi } from '@/api'
import { Modal, Form } from '@/components'
import { removeTenantItem } from '../form_items'

const props = defineProps({
  row: Object,
})
const emits = defineEmits(['ok'])
const FormRef = ref(null)
const store = useStore()
const loading = ref(false)
const formData = reactive({})
const after = read => {
  read()
  const { topUnit, tenantName } = props.row
  Object.assign(formData, { topUnit, tenantNameConf: tenantName })
}
const submit = async () => {
  await FormRef.value.Form.validateFields()
  loading.value = true
  const { code, message: msg } = await tenantApi.remove(formData)
  if (code === 0) {
    message.success(msg || '注销成功')
    // await setTenantUser(user)
    await store.dispatch('reloadUser')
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
