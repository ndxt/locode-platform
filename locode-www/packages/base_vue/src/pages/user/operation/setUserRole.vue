<template>
  <Modal title="新建用户角色" :width="400" :after="after" :submit="submit" :close="close">
    <template #icon>
      <a-button class="green">新建</a-button>
    </template>
    <a-form ref="FormRef" :model="formData" :rules="formRule" :disabled="loading" :labelCol="{ span: 6 }">
      <a-form-item label="姓名">{{ user.userName }}</a-form-item>
      <a-form-item label="角色名称" name="roleCode">
        <RoleSelect v-model:value="formData.roleCode" />
      </a-form-item>
      <a-form-item label="生效日期" name="date">
        <a-range-picker v-model:value="formData.date" format="YYYY-MM-DD" />
      </a-form-item>
      <a-form-item label="描述" name="changeDesc">
        <a-textarea v-model:value="formData.changeDesc" :rows="3" />
      </a-form-item>
    </a-form>
  </Modal>
</template>

<script setup>
import { ref, reactive } from 'vue'
import { message } from 'ant-design-vue'
import dayjs from 'dayjs'
import { powerApi } from '@/api'
import { Modal, RoleSelect } from '@/components'

const props = defineProps({
  user: Object,
})
const emits = defineEmits(['ok'])
const FormRef = ref(null)
const loading = ref(false)
const formData = reactive({})
const formRule = {
  roleCode: [{ required: true, message: '请选择角色' }],
  date: [{ required: true, message: '请选择生效日期' }],
}
const after = async read => {
  read()
  const { topUnit, userCode } = props.user
  Object.assign(formData, { topUnit, userCode })
}
const submit = async () => {
  await FormRef.value.validateFields()
  loading.value = true
  const [obtainDate, secedeDate] = formData.date
  const { code } = await powerApi.addUserRole({
    ...formData,
    obtainDate: dayjs(obtainDate).format('YYYY-MM-DD'),
    secedeDate: dayjs(secedeDate).format('YYYY-MM-DD'),
  })
  if (code === 0) {
    message.success('保存成功')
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
