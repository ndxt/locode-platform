<template>
  <Modal title="新建应用" :width="400" :after="after" :submit="submit" :close="close">
    <template #icon>
      <a-button class="green">新建</a-button>
    </template>
    <a-form ref="FormRef" :model="formData" :rules="formRule" :labelCol="{ span: 6 }">
      <a-form-item label="名称" name="appName">
        <a-input v-model:value="formData.appName" />
      </a-form-item>
      <a-form-item label="负责人" name="creator">
        <UserSelect v-model:value="formData.creator" />
      </a-form-item>
      <a-form-item label="指定应用ID" name="applicationId">
        <a-input v-model:value="formData.applicationId" />
      </a-form-item>
      <a-form-item label="Logo" name="logoFileId">
        <Upload listType="picture-card" applicationId="locode" path="static"
          @ok="({ fileId }) => formData.logoFileId = fileId" />
      </a-form-item>
    </a-form>
  </Modal>
</template>

<script setup>
import { ref, reactive, computed } from 'vue'
import { useStore } from 'vuex'
import { message } from 'ant-design-vue'
import { appApi } from '@/api'
import { Modal, UserSelect, Upload } from '@/components'

const emits = defineEmits(['ok'])
const FormRef = ref(null)
const store = useStore()
const userInfo = computed(() => store.state.userInfo)
const loading = ref(false)
const formData = reactive({})
const formRule = {
  appName: [{ required: true, message: '请输入名称' }],
  creator: [{ required: true, message: '请选择负责人' }],
}
const after = read => {
  read()
  formData.creator = userInfo.value.userCode
}
const submit = async () => {
  await FormRef.value.validate()
  loading.value = true
  const { code } = await appApi.add(formData)
  if (code === 0) {
    message.success('新增成功')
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
