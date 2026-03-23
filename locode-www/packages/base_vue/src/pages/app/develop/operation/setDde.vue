<template>
  <Modal :title="`${row?.optApiId ? '修改' : '新建'}接口`" :width="450" :after="after" :submit="submit" :close="close">
    <template #icon>
      <EditOutlined v-if="row?.optApiId" class="blue" />
      <a-button v-else class="green">新建</a-button>
    </template>
    <Form ref="FormRef" :items="developDdeItems.setDdeItem({ appInfo, typeOptions, levelOptions })" :data="formData"
      :disabled="loading" :labelCol="{ span: 5 }" />
  </Modal>
</template>

<script setup>
import { ref, reactive, computed } from 'vue'
import { useRoute } from 'vue-router'
import { useStore } from 'vuex'
import { message } from 'ant-design-vue'
import { ddeApi } from '@/api'
import { getCache } from '@/utils'
import { Modal, Form } from '@/components'
import { developDdeItems } from '../../form_items'

const props = defineProps({
  row: Object,
  typeOptions: Array,
  levelOptions: Array,
})
const emits = defineEmits(['ok'])
const FormRef = ref(null)
const route = useRoute()
const store = useStore()
const userInfo = getCache('userInfo')
const appInfo = computed(() => store.state.appInfo)
const loading = ref(false)
const formData = reactive({})
const after = async read => {
  const { row } = props
  const { applicationId, appName } = appInfo.value
  Object.assign(formData, {
    topUnit: userInfo.topUnit,
    applicationId,
    appName,
    moduleId: route.query.moduleId || '',
  })
  if (row) {
    //   const { code, data } = await ddeApi.get(row.optApiId)
    //   read()
    //   if (code === 0) {
    //     Object.assign(formData, data)
    //   }
    Object.assign(formData, row)
  }
  read()
}
const submit = async () => {
  await FormRef.value?.Form.validateFields()
  loading.value = true
  const { code } = await (props.row ? ddeApi.set(formData) : ddeApi.add(formData))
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
