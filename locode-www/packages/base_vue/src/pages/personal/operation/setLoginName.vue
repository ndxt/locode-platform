<template>
  <Modal title="修改登录名" :width="400" :after="after" :submit="submit" :close="close">
    <template #icon>
      <EditOutlined class="blue" />
    </template>
    <Form ref="FormRef" :items="setLoginNameItem" :data="formData" :disabled="loading" :labelCol="{ span: 6 }">
      <template #verifyCode>
        <a-input v-model:value="formData.verifyCode">
          <template #suffix>
            <SendVerify verifyType="V" :sendValue="formData.verifyChannel"
              :checkValue="async () => FormRef.Form.validateFields(['verifyChannel'])" />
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
import { setLoginNameItem } from '../form_items'

const emits = defineEmits(['ok'])
const FormRef = ref(null)
const store = useStore()
const userInfo = computed(() => store.getters.userInfo)
const loading = ref(false)
const formData = reactive({})
const after = async read => {
  read()
  const { userName, loginName } = userInfo.value
  Object.assign(formData, { userName, oldLoginName: loginName })
}
const submit = async () => {
  await FormRef.value.Form.validateFields()
  loading.value = true
  const { loginName, verifyChannel, verifyCode } = formData
  const { code } = await personalApi.changeLoginName({
    userCode: userInfo.value.userCode,
    loginName,
    verifyChannel,
    verifyCode,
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