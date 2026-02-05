<template>
  <Modal :title="vary.title" :width="vary.width" :submit="ok" :close="cancel">
    <template #icon>
      <div>
        删除表字段
        <a-tooltip title="这是一个重构操作">
          <QuestionCircleOutlined style="color: #929292; margin-left: 5px; cursor: help;" />
        </a-tooltip>
      </div>
    </template>

    <Form ref="FormRef" :items="delTableFieldItem" :data="data" :labelCol="{ span: vary.span }" />
  </Modal>
</template>

<script setup>
import { ref, computed } from 'vue'
import { message } from 'ant-design-vue'
import { batchDelField } from '../../api/metadata'
import { Modal, Form } from '@/components'
import { delTableFieldItem } from '../form_items'

const props = defineProps({
  batchParam: Object,
})
const emits = defineEmits(['ok'])

const FormRef = ref(null)
const data = ref({})
const vary = computed(() => {
  if (props.batchParam.isAll) {
    return {
      title: '删除全部表字段',
      width: 500,
      span: 4,
    }
  } else {
    return {
      title: '删除选中表字段',
      width: 700,
      span: 3,
    }
  }
})
const ok = async () => {
  await FormRef.value.Form.validateFields()
  const res = await batchDelField({ filter: props.batchParam.params, props: data.value })
  if (res.data.code === 0) {
    message.success('批量删除成功')
    emits('ok')
    return true
  }
  return false
}
const cancel = () => {
  FormRef.value?.Form.resetFields()
}
</script>

<style lang="less" scoped></style>