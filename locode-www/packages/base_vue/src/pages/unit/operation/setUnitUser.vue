<template>
  <Modal :title="`${row ? '修改' : '新建'}机构用户`" :after="after" :submit="submit" :close="close">
    <template #icon>
      <EditOutlined v-if="row" class="blue" />
      <a-button v-else class="green">新建</a-button>
    </template>
    <Form ref="FormRef" class="inline_form"
      :items="row ? setUnitUserItem : addUnitUserItem({ disabledUser: disabledUser.map(m => m.userCode) })"
      :data="formData" :disabled="loading" :labelCol="{ span: 8 }" />
  </Modal>
</template>

<script setup>
import { ref, reactive } from 'vue'
import { message } from 'ant-design-vue'
import { Modal, Form } from '@/components'
import { orgApi } from '@/api'
import { addUnitUserItem, setUnitUserItem } from '../form_items'

const props = defineProps({
  unit: Object,
  row: Object,
  disabledUser: Array,
})
const emits = defineEmits(['ok'])
const FormRef = ref(null)
const loading = ref(false)
const formData = reactive({})
const after = async read => {
  read()
  const { unit, row } = props
  if (row) {
    Object.assign(formData, row)
  } else {
    const { topUnit, unitCode, unitName } = unit
    Object.assign(formData, { topUnit, unitCode, unitName })
  }
}
const submit = async () => {
  await FormRef.value.Form.validateFields()
  loading.value = true
  const { code } = await (props.row ? orgApi.setUserUnit(formData) : orgApi.addUserUnit(formData))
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
