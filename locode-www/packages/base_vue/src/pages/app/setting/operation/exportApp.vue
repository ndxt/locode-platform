<template>
  <Modal title="按模块导出应用" :after="after" :submit="submit" :close="close">
    <template #icon>
      <a-button class="orange">按模块导出</a-button>
    </template>
    <Form ref="FormRef" :items="settingItems.exportAppItem({ appInfo })" :data="formData" :labelCol="{ span: 4 }" />
  </Modal>
</template>

<script setup>
import { ref, reactive, computed } from 'vue'
import { useStore } from 'vuex'
import { message } from 'ant-design-vue'
import { appApi } from '@/api'
import { Modal, Form } from '@/components'
import { settingItems } from '../../form_items'

const FormRef = ref(null)
const store = useStore()
const appInfo = computed(() => store.state.appInfo)
const loading = ref(false)
const formData = reactive({})
const after = read => {
  read()
  Object.assign(formData, appInfo.value)
}
const submit = async () => {
  await FormRef.value.Form.validateFields()
  loading.value = true
  const { code, data } = await appApi.prepareExportByOpt(appInfo.value.applicationId, formData.moduleId.join(','))
  if (code === 0 && data) {
    window.open(appApi.get(data))
    message.success('导出成功')
    return true
  }
  loading.value = false
}
const close = () => {
  FormRef.value?.Form.resetFields()
  loading.value = false
}
</script>
