<template>
  <Modal title="修改信息" :after="after" :submit="submit" :close="close">
    <template #icon>
      <a-button class="blue" size="small">修改信息</a-button>
    </template>
    <Form ref="FormRef" class="inline_form" :items="setInfoItem({ disabledDate, uploadOk })" :data="formData"
      :disabled="loading" :labelCol="{ span: 6 }" />
  </Modal>
</template>

<script setup>
import { ref, reactive, computed } from 'vue'
import { useStore } from 'vuex'
import { message } from 'ant-design-vue'
import dayjs from 'dayjs'
import { personalApi } from '@/api'
import { Modal, Form } from '@/components'
import { setInfoItem } from '../form_items'

const emits = defineEmits(['ok'])
const FormRef = ref(null)
const store = useStore()
const userInfo = computed(() => store.getters.userInfo)
const loading = ref(false)
const formData = reactive({})
const after = async read => {
  read()
  Object.assign(formData, { userInfo: userInfo.value }, { userBirthday: dayjs(userInfo.value.userBirthday) })
}
const disabledDate = c => c && c >= dayjs().endOf('day')
const uploadOk = ({ fileId }) => formData.avatarImage = fileId
const submit = async () => {
  await FormRef.value.Form.validateFields()
  loading.value = true
  const { userCode, userName, userSex, userDesc, avatarImage } = formData
  const { code } = await personalApi.updateSelf({
    userCode,
    userName,
    userSex,
    userDesc,
    avatarImage,
    userBirthday: dayjs(formData.userBirthday).format('YYYY-MM-DD'),
  })
  if (code === 0) {
    message.success('保存成功')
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