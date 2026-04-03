<template>
  <Modal title="重置密码" :width="300" :after="after" :submit="submit" :close="close">
    <template #icon>
      <a-tooltip title="重置密码" placement="right">
        <LockOutlined class="orange" />
      </a-tooltip>
    </template>
    <Form ref="FormRef" :items="setPasswordItem" :data="formData" :disabled="loading" :labelCol="{ span: 7 }">
      <template #newPassword>
        <a-input v-model:value="formData.newPassword">
          <template #suffix>
            <ReloadOutlined @click="formData.newPassword = getRandomString()" style="font-size: 18px;" />
          </template>
        </a-input>
      </template>
    </Form>
  </Modal>
</template>

<script setup>
import { ref, reactive, computed } from 'vue'
import { useStore } from 'vuex'
import { message } from 'ant-design-vue'
import { userApi } from '@/api'
import { getRandomString } from '@/utils'
import { Modal, Form } from '@/components'
import { setPasswordItem } from '../form_items'

const props = defineProps({
  row: Object,
})
const emits = defineEmits(['ok'])
const FormRef = ref(null)
const store = useStore()
const topUnit = computed(() => store.getters.userInfo?.topUnit)
const loading = ref(false)
const formData = reactive({})
const after = async read => {
  read()
  const { userName, loginName } = props.row
  Object.assign(formData, { userName, loginName, newPassword: getRandomString() })
}
const submit = async () => {
  await FormRef.value.Form.validateFields()
  loading.value = true
  const { code } = await userApi.changeUserPassword({
    topUnit: topUnit.value,
    userCode: props.row.userCode,
    newPassword: formData.newPassword,
  })
  if (code === 0) {
    message.loading(`密码已变更，请牢记：${formData.newPassword}`, 5)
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
