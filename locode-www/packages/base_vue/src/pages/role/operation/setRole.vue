<template>
  <Modal :title="`${row ? '修改' : '新建'}角色`" :width="400" :after="after" :submit="submit" :close="close">
    <template #icon>
      <EditOutlined v-if="row" class="blue" />
      <a-button v-else class="green">新建</a-button>
    </template>
    <Form ref="FormRef" :items="appInfo ? addRoleItem : setRoleItem({ options })" :data="formData" :disabled="loading"
      :labelCol="{ span: 6 }" />
  </Modal>
</template>

<script setup>
import { ref, reactive, computed } from 'vue'
import { useStore } from 'vuex'
import { message } from 'ant-design-vue'
import { appApi, powerApi } from '@/api'
import { Modal, Form } from '@/components'
import { addRoleItem, setRoleItem } from '../form_items'

const props = defineProps({
  row: Object,
  appInfo: Object,
})
const emits = defineEmits(['ok'])
const FormRef = ref(null)
const store = useStore()
const userInfo = computed(() => store.state.userInfo)
const loading = ref(false)
const formData = reactive({
  topUnit: userInfo.value.topUnit,
  isValid: 'T',
})
const options = ref([])
const after = async read => {
  const { code, data: { objList } = {} } = await appApi.list({ topUnit: userInfo.value.topUnit })
  options.value = [{ applicationId: 'GD', appName: '租户角色' }]
  if (code === 0 && objList && objList.length) {
    options.value.push(...objList)
  }
  const { row, appInfo } = props
  if (row) {
    const { code: code2, data } = await powerApi.getRole({
      topUnit: userInfo.value.topUnit,
      roleCode: row.roleCode,
    })
    if (code2 === 0) {
      Object.assign(formData, data)
    }
  } else {
    formData.applicationId = 'GD'
  }
  read()
  if (appInfo) {
    const { applicationId, appName } = appInfo
    formData.applicationId = applicationId
    formData.appName = appName
  }
}
const submit = async () => {
  await FormRef.value.Form.validate()
  loading.value = true
  const data = {
    ...formData,
    roleType: formData.applicationId === 'GD' ? 'D' : 'S'
  }
  const { code } = await (props.row ? powerApi.setRole(data) : powerApi.addRole(data))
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
