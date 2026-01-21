<template>
  <Modal :title="`${row ? '修改' : '新建'}角色`" :width="400" :after="after" :submit="submit" :close="close">
    <template #icon>
      <EditOutlined v-if="row" class="blue" />
      <a-button v-else class="green">新建</a-button>
    </template>
    <a-form ref="FormRef" :model="formData" :rules="formRule" :disabled="loading" :labelCol="{ span: 6 }">
      <a-form-item label="所属应用" name="applicationId">
        <template v-if="appInfo">{{ appInfo.appName }}</template>
        <a-select v-else v-model:value="formData.applicationId" :options="options"
          :fieldNames="{ value: 'applicationId', label: 'appName' }" />
      </a-form-item>
      <a-form-item label="编码" name="roleCode">
        <a-input v-model:value="formData.roleCode" />
      </a-form-item>
      <a-form-item label="名称" name="roleName">
        <a-input v-model:value="formData.roleName" />
      </a-form-item>
      <a-form-item label="描述" name="roleDesc">
        <a-textarea v-model:value="formData.roleDesc" :rows="3" />
      </a-form-item>
    </a-form>
  </Modal>
</template>

<script setup>
import { ref, reactive, computed } from 'vue'
import { useStore } from 'vuex'
import { message } from 'ant-design-vue'
import { appApi, powerApi } from '@/api'
import { Modal } from '@/components'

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
  isValid: 'T',
})
const formRule = {
  applicationId: [{ required: true, message: '请选择所属应用' }],
  roleCode: [{ required: true, message: '请输入编码' }],
  roleName: [{ required: true, message: '请输入名称' }],
}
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
  appInfo && (formData.applicationId = appInfo.applicationId)
}
const submit = async () => {
  await FormRef.value.validate()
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
  FormRef.value?.resetFields()
  loading.value = false
}
</script>

<style scoped lang="less"></style>
