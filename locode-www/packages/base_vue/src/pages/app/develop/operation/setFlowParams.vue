<template>
  <Modal :title="`${row ? '修改' : '新增'}${currentMode.title}`" :after="after" :submit="submit" :close="close">
    <template #icon>
      <EditOutlined v-if="row" class="blue" />
      <a-button v-else size="small" class="green">新增</a-button>
    </template>
    <Form ref="FormRef" :items="currentMode.items" :data="formData" :disabled="loading" :labelCol="{ span: 5 }" />
  </Modal>
</template>

<script setup>
import { ref, reactive, computed } from 'vue'
import { useRoute } from 'vue-router'
import { message } from 'ant-design-vue'
import { flowModuleApi } from '@/api'
import { Modal, Form } from '@/components'
import { developFlowItems } from '../../form_items'

const props = defineProps({
  type: { type: String, required: true },
  row: Object,
})
const emits = defineEmits(['ok'])
const route = useRoute()
const FormRef = ref(null)
const loading = ref(false)
const formData = reactive({})
const moduleId = computed(() => route.query.moduleId || '')
const currentMode = computed(() => renderMode[props.type])
const renderMode = reactive({
  variable: {
    title: '流程变量',
    items: developFlowItems.setFlowVariableItem,
    add: flowModuleApi.addVariable,
    set: flowModuleApi.setVariable,
  },
  stage: {
    title: '流程阶段',
    items: developFlowItems.setFlowStageItem,
    add: flowModuleApi.addStage,
    set: flowModuleApi.setStage,
  },
  role: {
    title: '流程角色',
    items: developFlowItems.setFlowRoleItem,
    add: flowModuleApi.addRole,
    set: flowModuleApi.setRole,
  },
  organize: {
    title: '流程机构',
    items: developFlowItems.setFlowOrganizeItem,
    add: flowModuleApi.addOrganize,
    set: flowModuleApi.setOrganize,
  },
})
const after = async read => {
  Object.assign(formData, { moduleId: moduleId.value }, props.row)
  read()
}
const submit = async () => {
  await FormRef.value?.Form?.validateFields()
  loading.value = true
  const { code } = await (props.row ? currentMode.value.set(formData) : currentMode.value.add(formData))
  if (code === 0) {
    message.success('保存成功')
    emits('ok')
    return true
  }
  loading.value = false
}
const close = () => {
  FormRef.value?.Form?.resetFields()
  loading.value = false
}
</script>

<style scoped lang="less"></style>
