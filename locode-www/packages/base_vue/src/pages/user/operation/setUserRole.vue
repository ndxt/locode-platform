<template>
  <Modal title="新建用户角色" :width="400" :after="after" :submit="submit" :close="close">
    <template #icon>
      <a-button class="green">新建</a-button>
    </template>
    <Form ref="FormRef" :items="setUserRoleItem({ disabledDate })" :data="formData" :disabled="loading"
      :labelCol="{ span: 6 }" />
  </Modal>
</template>

<script setup>
import { ref, reactive, computed } from 'vue'
import { useStore } from 'vuex'
import { message } from 'ant-design-vue'
import dayjs from 'dayjs'
import { powerApi } from '@/api'
import { Modal, Form } from '@/components'
import { setUserRoleItem } from '../form_items'

const props = defineProps({
  user: Object,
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
  const { userCode, userName } = props.user
  Object.assign(formData, { userCode, userName })
}
const disabledDate = c => c && c < dayjs().startOf('day')
const submit = async () => {
  await FormRef.value.Form.validateFields()
  loading.value = true
  const [obtainDate, secedeDate] = formData.date
  delete formData.date
  const { code } = await powerApi.addUserRole({
    ...formData,
    obtainDate: dayjs(obtainDate).format('YYYY-MM-DD'),
    secedeDate: dayjs(secedeDate).format('YYYY-MM-DD'),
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

<style scoped lang="less"></style>
