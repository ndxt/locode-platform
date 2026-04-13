<template>
  <Modal :title="`${row ? '修改' : '新增'}数据范围`" :after="after" :submit="submit" :close="close">
    <template #icon>
      <EditOutlined v-if="row" class="blue" />
      <a-button v-else class="green" size="small">新建</a-button>
    </template>
    <Form ref="FormRef" :items="developDdeItems.setDdeScopeItem({ appInfo })" :data="formData" :disabled="loading"
      :labelCol="{ span: 4 }" />
  </Modal>
</template>

<script setup>
import { ref, reactive, computed } from 'vue'
import { useRoute } from 'vue-router'
import { useStore } from 'vuex'
import { message } from 'ant-design-vue'
import { Modal, Form } from '@/components'
import { ddeScopeApi } from '@/api'
import { developDdeItems } from '../../form_items'

const props = defineProps({
  row: { type: Object, default: null },
})
const emits = defineEmits(['ok'])
const FormRef = ref(null)
const route = useRoute()
const store = useStore()
const appInfo = computed(() => store.state.appInfo)
const moduleId = computed(() => route.query.moduleId || '')
const loading = ref(false)
const formData = reactive({})
const after = read => {
  const { row } = props
  Object.assign(formData, { moduleId: moduleId.value })
  if (row) {
    Object.assign(formData, row)
  }
  read()
}
const submit = async () => {
  await FormRef.value.Form.validateFields()
  loading.value = true
  const { code } = await (props.row ? ddeScopeApi.set(formData) : ddeScopeApi.add(formData))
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
