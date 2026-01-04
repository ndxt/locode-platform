<template>
  <Modal :attrs="{ title: '修改手机号', width: 400 }" :submit="submit" :close="close">
    <template #icon>
      <a-tooltip title="修改">
        <EditOutlined class="blue" />
      </a-tooltip>
    </template>
    <a-form ref="FormRef" :model="formData" :rules="formRule" :disabled="loading" :labelCol="{ span: 6 }">
      <a-form-item label="姓名">{{ userInfo.userName }}</a-form-item>
      <a-form-item label="登录名">{{ userInfo.loginName }}</a-form-item>
      <a-form-item label="原手机号">{{ userInfo.phoneNumber ?? '暂无' }}</a-form-item>
      <a-form-item label="新手机号" name="phoneNumber">
        <a-input v-model:value="formData.phoneNumber" />
      </a-form-item>
      <a-form-item label="验证码" name="verifyCode">
        <a-input v-model:value="formData.verifyCode">
          <template #suffix>
            <SendVerify verifyType="C" :sendValue="formData.phoneNumber"
              :checkValue="async () => FormRef.validateFields(['phoneNumber'])" />
          </template>
        </a-input>
      </a-form-item>
    </a-form>
  </Modal>
</template>

<script setup>
import { ref, reactive, computed, defineEmits } from 'vue'
import { useStore } from 'vuex'
import { message } from 'ant-design-vue'
import { userApi } from '@/api'
import { checkRule } from '@/utils'
import { Modal, SendVerify } from '@/components'

const emits = defineEmits(['ok'])
const FormRef = ref(null)
const store = useStore()
const userInfo = computed(() => store.state.userInfo)
const loading = ref(false)
const formData = reactive({})
const formRule = {
  phoneNumber: [{ required: true, validator: (rule, value) => checkRule('phone', value, '新手机号') }],
  verifyCode: [{ required: true, message: '请输入验证码' }],
}
const submit = async () => {
  await FormRef.value.validateFields()
  loading.value = true
  const { phoneNumber, verifyCode } = formData
  const { code } = await userApi.changePhone({
    userCode: userInfo.value.userCode,
    phoneNumber,
    verifyCode,
    verifyChannel: 'P',
  })
  if (code === 0) {
    message.success('修改成功')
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