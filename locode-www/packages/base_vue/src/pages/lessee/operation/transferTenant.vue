<template>
  <Modal title="转让归属人" :width="400" :after="after" :submit="submit" :close="close">
    <template #icon>
      <a-button class="orange">转让归属人</a-button>
    </template>
    <Form ref="FormRef" :items="transferTenantItem({ userInfo })" :data="formData" :disabled="loading"
      :labelCol="{ span: 5 }" />
  </Modal>
</template>

<script setup>
import { ref, reactive, computed } from 'vue'
import { useStore } from 'vuex'
import { message } from 'ant-design-vue'
import { tenantApi } from '@/api'
import { Modal, Form } from '@/components'
import { transferTenantItem } from '../form_items'

const props = defineProps({
  row: Object,
})
const emits = defineEmits(['ok'])
const FormRef = ref(null)
const store = useStore()
const userInfo = computed(() => store.getters.userInfo)
const loading = ref(false)
const formData = reactive({})
const after = read => {
  read()
  const { userName } = userInfo.value
  const { topUnit, tenantName } = props.row
  Object.assign(formData, {
    topUnit,
    tenantName,
    userName,
  })
}
const submit = async () => {
  await FormRef.value.Form.validateFields()
  loading.value = true
  const { code, message: msg } = await tenantApi.transfer(formData)
  if (code === 0) {
    message.success(msg || '转让成功')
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
