<template>
  <Modal title="新建应用" :width="400" :after="after" :submit="submit" :close="close">
    <template #icon>
      <EditOutlined v-if="row" class="blue" />
      <a-button v-else class="green">新建</a-button>
    </template>
    <Form ref="FormRef" :items="setAppItem({ uploadOk })" :data="formData" :disabled="loading"
      :labelCol="{ span: 6 }" />
  </Modal>
</template>

<script setup>
import { ref, reactive, computed } from 'vue'
import { useStore } from 'vuex'
import { message } from 'ant-design-vue'
import { appApi } from '@/api'
import { Modal, Form } from '@/components'
import { setAppItem } from '../form_items'

const props = defineProps({
  row: Object,
})
const emits = defineEmits(['ok'])
const FormRef = ref(null)
const store = useStore()
const topUnit = computed(() => store.getters.userInfo?.topUnit)
const loading = ref(false)
const formData = reactive({})
const after = async read => {
  Object.assign(formData, { topUnit: topUnit.value })
  const { row } = props
  if (row) {
    const { code, data } = await appApi.get(row.applicationId)
    if (code === 0) {
      Object.assign(formData, data)
    }
  }
  read()
}
const uploadOk = ({ fileId }) => formData.logoFileId = fileId
const submit = async () => {
  await FormRef.value.Form.validateFields()
  loading.value = true
  const { code } = await appApi.add(formData)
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
