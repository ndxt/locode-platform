<template>
  <Modal title="新建角色用户" :width="400" :after="after" :submit="submit" :close="close">
    <template #icon>
      <a-button class="green">新建</a-button>
    </template>
    <Form ref="FormRef" :items="setRoleUserItem({ disabledUser: disabledUser.map(m => m.userCode) })"
      :data="formData" :disabled="loading" :labelCol="{ span: 6 }" />
  </Modal>
</template>

<script setup>
import { ref, reactive, computed } from 'vue'
import { useStore } from 'vuex'
import { message } from 'ant-design-vue'
import { powerApi } from '@/api'
import { Modal, Form } from '@/components'
import { setRoleUserItem } from '../form_items'

const props = defineProps({
  role: Object,
  disabledUser: Array,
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
  const { roleCode, roleName } = props.role
  Object.assign(formData, { roleCode, roleName })
}
const submit = async () => {
  await FormRef.value.Form.validate()
  loading.value = true
  const { code } = await powerApi.addUserRole(formData)
  if (code === 0) {
    message.success('保存成功')
    emits('ok')
    return true
  }
}
const close = () => {
  FormRef.value?.Form.resetFields()
  loading.value = false
}
</script>

<style scoped lang="less"></style>
