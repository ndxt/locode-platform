<template>
  <Modal title="转让归属人" :width="400" :after="after" :submit="submit" :close="close">
    <template #icon>
      <a-button class="orange">转让归属人</a-button>
    </template>
    <a-form ref="FormRef" :model="formData" :rules="formRule" :disabled="loading" :labelCol="{ span: 5 }">
      <a-form-item label="租户名称">{{ userInfo.topUnitName }}</a-form-item>
      <a-form-item label="转让人">{{ userInfo.userName }}</a-form-item>
      <a-form-item label="受让人" name="assigneeUserCode">
        <UserSelect v-model:value="formData.assigneeUserCode" :disabledOption="[userInfo.userCode]" />
      </a-form-item>
      <a-form-item label="原因" name="businessReason">
        <a-textarea v-model:value="formData.businessReason" :rows="3" />
      </a-form-item>
    </a-form>
  </Modal>
</template>

<script setup>
import { ref, reactive, computed } from 'vue'
import { useStore } from 'vuex'
import { message } from 'ant-design-vue'
import { tenantApi } from '@/api'
import { Modal, UserSelect } from '@/components'

const emits = defineEmits(['ok'])
const FormRef = ref(null)
const store = useStore()
const userInfo = computed(() => store.state.userInfo)
const loading = ref(false)
const formData = reactive({})
const formRule = {
  assigneeUserCode: [{ required: true, message: '请选择受让人' }],
  businessReason: [{ required: true, message: '请输入原因' }],
}
const after = read => {
  read()
  const { topUnit, userCode, userName } = userInfo.value
  Object.assign(formData, {
    topUnit,
    assignorUserCode: userCode,
    assignorUserName: userName,
  })
}
const submit = async () => {
  await FormRef.value.validate()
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
  FormRef.value?.resetFields()
  loading.value = false
}
</script>

<style scoped lang="less"></style>
