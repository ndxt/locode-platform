<template>
  <Modal :title="`${row ? '修改' : '新建'}机构`" :width="600" :after="after" :submit="submit" :close="close">
    <template #icon>
      <EditOutlined v-if="row" class="blue" />
      <a-button v-else class="green">新建</a-button>
    </template>
    <Form ref="FormRef" class="inline_form" :items="row ? setUnitItem({ disabledUnit: [row.unitCode] }) : addUnitItem"
      :data="formData" :disabled="loading" :labelCol="{ span: 6 }" />
  </Modal>
</template>

<script setup>
import { ref, reactive, computed } from 'vue'
import { useStore } from 'vuex'
import { message } from 'ant-design-vue'
import { Modal, Form } from '@/components'
import { orgApi } from '@/api'
import { addUnitItem, setUnitItem } from '../form_items'

const props = defineProps({
  parent: Object,
  row: Object,
})
const emits = defineEmits(['ok'])
const FormRef = ref(null)
const store = useStore()
const userInfo = computed(() => store.state.userInfo)
const loading = ref(false)
const formData = reactive({
  topUnit: userInfo.value.topUnit,
  unitStatus: 'T',
})
const after = async read => {
  const { parent, row } = props
  if (row) {
    const { code, data } = await orgApi.getUnit({
      topUnit: userInfo.value.topUnit,
      unitCode: row.unitCode,
    })
    if (code === 0) {
      Object.assign(formData, data)
    }
  } else {
    const { unitCode, unitName } = parent
    formData.parentUnit = unitCode
    formData.parentUnitName = unitName
  }
  read()
}
const submit = async () => {
  await FormRef.value.Form.validateFields()
  loading.value = true
  const { code } = await (props.row ? orgApi.setUnit(formData) : orgApi.addUnit(formData))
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
