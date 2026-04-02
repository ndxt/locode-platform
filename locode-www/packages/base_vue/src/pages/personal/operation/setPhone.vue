<template>
  <Modal title="修改手机号" :width="400" :after="after" :submit="submit" :close="close">
    <template #icon>
      <EditOutlined class="blue" />
    </template>
    <Form ref="FormRef" :items="setPhoneItem" :data="formData" :disabled="loading" :labelCol="{ span: 6 }">
      <template #verifyCode>
        <a-input v-model:value="formData.verifyCode">
          <template #suffix>
            <SendVerify verifyType="C" :sendValue="formData.phoneNumber"
              :checkValue="async () => FormRef.Form.validateFields(['phoneNumber'])" />
          </template>
        </a-input>
      </template>
    </Form>
  </Modal>
</template>

<script setup>
import { ref, reactive, computed } from 'vue'
import { useStore } from 'vuex'
import { message } from 'ant-design-vue'
import { personalApi } from '@/api'
import { Modal, Form, SendVerify } from '@/components'
import { setPhoneItem } from '../form_items'

const emits = defineEmits(['ok'])
const FormRef = ref(null)
const store = useStore()
const userInfo = computed(() => store.getters.userInfo)
const loading = ref(false)
const formData = reactive({})
const after = async read => {
  read()
  const { userName, loginName, phoneNumber } = userInfo.value
  Object.assign(formData, { userName, loginName, oldPhone: phoneNumber ?? '暂无' })
}
const submit = async () => {
  await FormRef.value.Form.validateFields()
  loading.value = true
  const { phoneNumber, verifyCode } = formData
  const { code } = await personalApi.changePhone({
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
  FormRef.value?.Form.resetFields()
  loading.value = false
}
</script>

<style scoped lang="less"></style>