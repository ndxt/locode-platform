<template>
  <Modal :title="`${row ? '修改' : '新建'}流程`" :width="450" :after="after" :submit="submit" :close="close">
    <template #icon>
      <EditOutlined v-if="row" class="blue" />
      <a-button v-else class="green">新建</a-button>
    </template>
    <Form ref="FormRef" :items="developFlowItems.setFlowItem({ appInfo, disabledOption: [appInfo.applicationId] })"
      :data="formData" :disabled="loading" :labelCol="{ span: 5 }" />
  </Modal>
</template>

<script setup>
import { ref, reactive, computed } from 'vue'
import { useRoute } from 'vue-router'
import { useStore } from 'vuex'
import { message } from 'ant-design-vue'
import { flowDefineApi } from '@/api'
import { Modal, Form } from '@/components'
import { developFlowItems } from '../../form_items'

const props = defineProps({
  row: Object,
})
const emits = defineEmits(['ok'])
const FormRef = ref(null)
const route = useRoute()
const store = useStore()
const appInfo = computed(() => store.state.appInfo)
const moduleId = computed(() => route.query.moduleId || '')
const loading = ref(false)
const formData = reactive({})
const after = async read => {
  const { row } = props
  const { applicationId, appName } = appInfo.value
  Object.assign(formData, {
    applicationId,
    appName,
    moduleId: moduleId.value,
  })
  if (row) {
    const { code, data } = await flowDefineApi.get(row.flowCode)
    read()
    if (code === 0) {
      Object.assign(formData, data)
    }
  }
  read()
}
const submit = async () => {
  await FormRef.value?.Form.validateFields()
  loading.value = true
  const { code } = await (props.row ? flowDefineApi.set(formData) : flowDefineApi.add(formData))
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
