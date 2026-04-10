<template>
  <Modal :title="`复制${currentMode.items.title}`" :width="450" :after="after" :submit="submit" :close="close">
    <template #icon>
      <a-tooltip title="复制">
        <CopyOutlined class="orange" />
      </a-tooltip>
    </template>
    <Form ref="FormRef" :items="developItems.copyChunkItem(currentMode.items)" :data="formData" :disabled="loading"
      :labelCol="{ span: 5 }" />
  </Modal>
</template>

<script setup>
import { ref, reactive, computed } from 'vue'
import { message } from 'ant-design-vue'
import { pageApi, ddeApi, flowDefineApi } from '@/api'
import { Modal, Form } from '@/components'
import { developItems } from '../../form_items'

const props = defineProps({
  type: { type: String, required: true },
  row: Object,
})
const emits = defineEmits(['ok'])
const FormRef = ref(null)
const loading = ref(false)
const formData = reactive({})
const currentMode = computed(() => renderMode[props.type])
const renderMode = reactive({
  page: {
    items: { code: 'pageId', name: 'pageName', title: '页面' },
    get: pageApi.get,
    copy: pageApi.add,
  },
  dde: {
    items: { code: 'optApiId', name: 'optName', title: '接口' },
    get: ddeApi.get,
    copy: ddeApi.add,
  },
  flow: {
    items: { code: 'flowCode', name: 'flowName', title: '流程' },
    get: flowDefineApi.get,
    copy: flowDefineApi.copy,
  },
})
const after = async read => {
  const { row } = props
  const { code: id, name } = currentMode.value.items
  if (row) {
    const { code, data } = await currentMode.value.get(row[id])
    if (code === 0) {
      Object.assign(formData, data, { [name]: `${data[name]}-副本` })
    }
  }
  read()
}
const submit = async () => {
  await FormRef.value.Form.validateFields()
  loading.value = true
  delete formData[currentMode.value.items.code]
  const { code } = await currentMode.value.copy(formData)
  if (code === 0) {
    message.success('复制成功')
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
