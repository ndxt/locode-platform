<template>
  <Modal title="修改信息" :after="after" :submit="submit" :close="close">
    <template #icon>
      <a-button class="blue" size="small">修改信息</a-button>
    </template>
    <a-form ref="FormRef" class="inline_form" :model="formData" :rules="formRule" :disabled="loading"
      :labelCol="{ span: 6 }">
      <a-form-item label="登录名">{{ userInfo.loginName }}</a-form-item>
      <a-form-item label="姓名" name="userName">
        <a-input v-model:value="formData.userName" />
      </a-form-item>
      <a-form-item label="性别" name="userSex">
        <a-radio-group v-model:value="formData.userSex">
          <a-radio value="M">男</a-radio>
          <a-radio value="W">女</a-radio>
        </a-radio-group>
      </a-form-item>
      <a-form-item label="生日" name="userBirthday">
        <a-date-picker v-model:value="formData.userBirthday" format="YYYY-MM-DD" :disabledDate="disabledDate" />
      </a-form-item>
      <div style="width: 100%;">
        <a-form-item label="描述" name="userDesc" :labelCol="{ span: 3 }">
          <a-textarea v-model:value="formData.userDesc" :rows="3" />
        </a-form-item>
      </div>
      <div style="width: 100%;">
        <a-form-item label="头像" name="avatarImage" :labelCol="{ span: 3 }">
          <Upload listType="picture-card" osId="locode" path="avatar"
            :ok="({ fileId }) => formData.avatarImage = fileId" />
        </a-form-item>
      </div>
    </a-form>
  </Modal>
</template>

<script setup>
import { ref, reactive, computed } from 'vue'
import { useStore } from 'vuex'
import { message } from 'ant-design-vue'
import dayjs from 'dayjs'
import { userApi } from '@/api'
import { Modal, Upload } from '@/components'

const emits = defineEmits(['ok'])
const FormRef = ref(null)
const store = useStore()
const userInfo = computed(() => store.state.userInfo)
const loading = ref(false)
const formData = reactive({})
const formRule = {
  userName: [{ required: true, message: '请输入姓名' }],
}
const after = async read => {
  read()
  Object.assign(formData, userInfo.value, { userBirthday: dayjs(userInfo.value.userBirthday) })
}
const disabledDate = c => c && c >= dayjs().endOf('day')
const submit = async () => {
  await FormRef.value.validateFields()
  loading.value = true
  const { userCode, userName, userSex, userDesc, avatarImage } = formData
  const { code } = await userApi.update({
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
  FormRef.value.resetFields()
  loading.value = false
}
</script>

<style scoped lang="less"></style>