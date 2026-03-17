<template>
  <Modal title="创建版本" :width="400" :after="after" :submit="submit" :close="close">
    <template #icon>
      <a-button class="green">创建版本</a-button>
    </template>
    <Form ref="FormRef" :items="settingItems.setVersionItem" :data="formData" :disabled="loading"
      :labelCol="{ span: 4 }" />
  </Modal>
</template>

<script setup>
import { ref, reactive, computed } from 'vue'
import { useStore } from 'vuex'
import { message } from 'ant-design-vue'
import dayjs from 'dayjs'
import { versionApi } from '@/api'
import { Modal, Form } from '@/components'
import { settingItems } from '../../form_items'

const emits = defineEmits(['ok'])
const FormRef = ref(null)
const store = useStore()
const appInfo = computed(() => store.state.appInfo)
const loading = ref(false)
const formData = reactive({})
const actionApi = computed(() => {
  switch (formData.versionType) {
    case 'D':
      return versionApi.draft(formData)
    case 'P':
      return versionApi.published(formData)
    case 'G':
      return versionApi.pull(formData)
  }
})
const after = read => {
  read()
  const { applicationId, appName } = appInfo.value
  Object.assign(formData, {
    applicationId,
    appName,
    versionType: 'D',
    versionLabel: `v_${dayjs().format('YYYY-MM-DD HH:mm:ss')}`,
  })
}
const submit = async () => {
  await FormRef.value.Form.validateFields()
  loading.value = true
  const { code } = await actionApi.value()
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
