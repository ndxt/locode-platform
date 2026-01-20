<template>
  <Modal title="注销租户" :width="400" :submit="submit" :close="close">
    <template #icon>
      注销租户
    </template>
    <a-alert showIcon message="注销当前租户" description="一旦注销租户成功，就无法挽回，请确认是否进行注销操作？" type="error"
      style="margin-bottom: 20px;">
      <template #icon>
        <ExclamationCircleOutlined />
      </template>
    </a-alert>
    <a-form ref="FormRef" :model="formData" :rules="formRule" :disabled="loading" :labelCol="{ span: 6 }">
      <a-form-item label="租户名称" name="tenantName">
        <a-input v-model:value="formData.tenantName" />
      </a-form-item>
    </a-form>
  </Modal>
</template>

<script setup>
import { ref, reactive, computed } from 'vue'
import { useStore } from 'vuex'
import { message } from 'ant-design-vue'
import { tenantApi } from '@/api'
import { Modal } from '@/components'

const emits = defineEmits(['ok'])
const FormRef = ref(null)
const store = useStore()
const userInfo = computed(() => store.state.userInfo)
const loading = ref(false)
const formData = reactive({})
const formRule = {
  tenantName: [{
    required: true,
    validator: (rule, value) => {
      if (!value) return Promise.reject('请输入当前租户名称')
      if (userInfo.value.topUnitName !== value) Promise.reject('当前租户名称不正确')
      return Promise.resolve(true)
    },
  }],
}
const submit = async () => {
  await FormRef.value.validate()
  loading.value = true
  const { topUnit, userCode } = userInfo.value
  const { code, message: msg } = await tenantApi.remove({
    topUnit,
    ownUser: userCode,
  })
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
  FormRef.value?.resetFields()
  loading.value = false
}
</script>

<style scoped lang="less"></style>
