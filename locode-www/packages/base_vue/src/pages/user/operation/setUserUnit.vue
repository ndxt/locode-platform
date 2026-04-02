<template>
  <Modal :title="`${row ? '修改' : '新建'}用户机构`" :after="after" :submit="submit" :close="close">
    <template #icon>
      <EditOutlined v-if="row" class="blue" />
      <a-button v-else class="green">新建</a-button>
    </template>
    <Form ref="FormRef" class="inline_form"
      :items="row ? setUserUnitItem : addUserUnitItem({ disabledOption: disabledUnit.map(m => m.unitCode) })"
      :data="formData" :disabled="loading" :labelCol="{ span: 8 }" />
  </Modal>
</template>

<script setup>
import { ref, reactive, computed } from 'vue'
import { useStore } from 'vuex'
import { message } from 'ant-design-vue'
import { Modal, Form } from '@/components'
import { orgApi } from '@/api'
import { addUserUnitItem, setUserUnitItem } from '../form_items'

const props = defineProps({
  user: Object,
  row: Object,
  disabledUnit: Array,
})
const emits = defineEmits(['ok'])
const FormRef = ref(null)
const store = useStore()
const topUnit = computed(() => store.getters.userInfo?.topUnit)
const loading = ref(false)
const formData = reactive({
  topUnit: topUnit.value,
})
const after = async read => {
  read()
  const { user, row } = props
  if (row) {
    Object.assign(formData, row)
  } else {
    const { userCode, userName } = user
    Object.assign(formData, { userCode, userName })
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
