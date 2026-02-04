<template>
  <Modal title="编辑表属性" :width="500" :after="after" :submit="submit" :close="close">
    <template #icon>
      <div style="width: 126px; padding: 5px 10px;">编辑表属性</div>
    </template>
    <Form ref="FormRef" :items="setTableAttrItem({ selected: batchParams.selected.length })" :data="formData"
      :disabled="loading" :labelCol="{ span: 6 }" />
  </Modal>
</template>

<script setup>
import { ref, reactive } from 'vue'
import { message } from 'ant-design-vue'
import { metaApi } from '@/api'
import { Modal, Form } from '@/components'
import { setTableAttrItem } from '../form_items'

const props = defineProps({
  batchParams: Object,
})
const emits = defineEmits(['ok'])
const FormRef = ref(null)
const loading = ref(false)
const formData = reactive({})
const after = async read => {
  read()
  const { batchParams } = props
  Object.assign(formData, {
    ...batchParams,
    tables: batchParams.selected.map(m => (`${m.tableName}（${m.tableLabelName}）`)).join('\n'),
  })
}
const submit = async () => {
  const { resourceId: databaseId, filterType, selected, deleteTagField, checkVersionField } = formData
  if (!deleteTagField && !checkVersionField) {
    message.error('请至少输入一项')
    return
  }
  loading.value = true
  const { code } = await metaApi.batchTableAttr({
    filter: { databaseId, filterType, tableIds: selected.map(m => m.tableId) },
    props: { deleteTagField, checkVersionField },
  })
  if (code === 0) {
    message.success('保存成功')
    emits('ok')
    return true
  }
  loading.value = false
}
const close = () => {
  FormRef.value?.Form.resetFields()
}
</script>

<style scoped lang="less"></style>