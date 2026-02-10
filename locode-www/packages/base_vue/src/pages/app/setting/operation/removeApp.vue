<template>
  <Modal title="删除应用" :after="after" :submit="submit" :close="close">
    <template #icon>
      <a-button class="red">删除应用</a-button>
    </template>
    <a-alert showIcon message="删除当前应用" description="一旦删除应用成功，就无法挽回，请确认是否进行删除操作。" type="error"
      style="margin-bottom: 25px;">
      <template #icon>
        <AlertOutlined />
      </template>
    </a-alert>
    <Form ref="FormRef" :items="settingRemoveAppItem" :data="formData" :labelCol="{ span: 3 }" />
  </Modal>
</template>

<script setup>
import { ref, reactive, computed } from 'vue'
import { useRouter } from 'vue-router'
import { useStore } from 'vuex'
import { message } from 'ant-design-vue'
import { appApi } from '@/api'
import { Modal, Form } from '@/components'
import { settingRemoveAppItem } from '../../form_items'

const FormRef = ref(null)
const router = useRouter()
const store = useStore()
const appInfo = computed(() => store.state.appInfo)
const loading = ref(false)
const formData = reactive({})
const after = read => {
  read()
  Object.assign(formData, { appNameConf: appInfo.value.appName })
}
const submit = async () => {
  await FormRef.value.Form.validateFields()
  loading.value = true
  const { code } = await appApi.remove(appInfo.value.applicationId)
  if (code === 0) {
    message.success('删除成功，当前应用信息已失效，已返回应用列表...')
    router.push({ name: 'application' })
    return true
  }
  loading.value = false
}
const close = () => {
  FormRef.value?.Form.resetFields()
  loading.value = false
}
</script>
