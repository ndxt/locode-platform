<template>
  <Modal title="审核用户" :width="300" :after="after" :submit="submit" :close="close">
    <template #icon>
      <a-tooltip title="审核加入" placement="right">
        <UserAddOutlined class="orange" />
      </a-tooltip>
    </template>
    <Form ref="FormRef"
      :items="formData.isAccept ? acceptUserItem({ clearValidate }) : rejectUserItem({ clearValidate })"
      :data="formData" :disabled="loading" :labelCol="{ span: 5 }" />
  </Modal>
</template>

<script setup>
import { ref, reactive, computed } from 'vue'
import { useStore } from 'vuex'
import { message } from 'ant-design-vue'
import { orgApi } from '@/api'
import { Modal, Form } from '@/components'
import { acceptUserItem, rejectUserItem } from '../form_items'

const props = defineProps({
  row: Object,
})
const emits = defineEmits(['ok'])
const FormRef = ref(null)
const store = useStore()
const topUnit = computed(() => store.getters.userInfo?.topUnit)
const formData = reactive({
  isAccept: true,
})
const loading = ref(false)
const after = async read => {
  read()
  const { userCode, userName, unitCode } = props.row
  Object.assign(formData, { topUnit: topUnit.value, userCode, userName, unitCode })
}
const clearValidate = () => FormRef.value?.Form.clearValidate()
const submit = async () => {
  await FormRef.value.Form.validateFields()
  loading.value = true
  const { code } = await (formData.isAccept ? orgApi.acceptApply(formData) : orgApi.rejectApply(formData))
  if (code === 0) {
    message.success(formData.isAccept ? '已同意' : '已拒绝')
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
