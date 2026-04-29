<template>
  <Modal title="添加组员" :width="400" :after="after" :submit="submit" :close="close">
    <template #icon>
      <a-tooltip title="邀请成员" class="invite_action">
        <UserAddOutlined class="blue" />
      </a-tooltip>
    </template>
    <Form ref="FormRef" :items="toolbarItems.inviteMemberItem({ disabledOption })" :data="formData" :disabled="loading"
      :labelCol="{ span: 5 }" />
  </Modal>
</template>

<script setup>
import { ref, reactive, computed } from 'vue'
import { useStore } from 'vuex'
import { message } from 'ant-design-vue'
import { groupApi } from '@/api'
import { Modal, Form } from '@/components'
import { toolbarItems } from '../../form_items'

const props = defineProps({
  appInfo: { type: Object, default: () => ({}) },
  disabledOption: { type: Array, default: () => [] },
})
const emits = defineEmits(['ok'])
const FormRef = ref(null)
const store = useStore()
const topUnit = computed(() => store.getters.userInfo?.topUnit)
const loading = ref(false)
const formData = reactive({
  appName: '',
  userCode: '',
})

const after = read => {
  read()
  formData.appName = props.appInfo?.appName || ''
  formData.userCode = ''
}
const submit = async () => {
  await FormRef.value.Form.validateFields()
  if (!formData.userCode) return

  loading.value = true
  const { code } = await groupApi.add({
    topUnit: topUnit.value,
    groupId: props.appInfo?.applicationId,
    userCode: formData.userCode,
    roleCode: 'developer',
  })
  loading.value = false

  if (code === 0) {
    message.success('添加成功')
    emits('ok')
    return true
  }
}
const close = () => {
  FormRef.value?.Form.resetFields()
  loading.value = false
}
</script>

<style scoped lang="less">
.invite_action :deep(.anticon) {
  font-size: 20px;
  cursor: pointer;
}
</style>
