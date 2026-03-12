<template>
  <Modal :title="`${row ? '修改' : '新建'}版本`" :width="400" :after="after" :submit="submit" :close="close">
    <template #icon>
      <EditOutlined v-if="row" class="blue" />
      <a-button v-else class="green">新建</a-button>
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

const props = defineProps({
  row: Object,
})
const emits = defineEmits(['ok'])
const FormRef = ref(null)
const store = useStore()
const appInfo = computed(() => store.state.appInfo)
const loading = ref(false)
const formData = reactive({})
const after = read => {
  read()
  const { applicationId, appName } = appInfo.value
  Object.assign(formData, { applicationId, appName })
  const { row } = props
  if (row) {
    Object.assign(formData, row)
  } else {
    formData.versionLabel = `a_${dayjs().format('YYYY-MM-DD HH:mm:ss')}`
  }
}
const submit = async () => {
  await FormRef.value.Form.validateFields()
  loading.value = true
  const { code } = await versionApi.draft(formData)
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
