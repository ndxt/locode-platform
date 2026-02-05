<template>
  <Modal title="编辑表属性" :width="500" :after="after" :submit="submit" :close="close">
    <template #icon>
      <div style="width: 126px; padding: 5px 10px;">编辑表属性</div>
    </template>
    <Form ref="FormRef" :items="setTableAttrItem({ selected: hasTables })" :data="formData" :disabled="loading"
      :labelCol="{ span: 6 }">
      <template #tables>
        <ul v-if="hasTables">
          <li v-for="v in formData.selected">{{ v.tableName }}（{{ v.tableLabelName }}）</li>
        </ul>
      </template>
    </Form>
  </Modal>
</template>

<script setup>
import { ref, reactive, computed } from 'vue'
import { message } from 'ant-design-vue'
import { metaApi } from '@/api'
import { Modal, Form } from '@/components'
import { setTableAttrItem } from '../form_items'

const props = defineProps({
  batchParams: Object,
})
const emits = defineEmits(['ok'])
const FormRef = ref(null)
const hasTables = computed(() => formData.filterType === 'select' && formData.selected.length)
const loading = ref(false)
const formData = reactive({})
const after = async read => {
  read()
  const { batchParams } = props
  Object.assign(formData, batchParams)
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
  loading.value = false
}
</script>

<style scoped lang="less">
ul {
  max-height: 300px;
  overflow: hidden auto;
}
</style>