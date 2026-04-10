<template>
  <Modal title="上传文件" :after="after" :footer="false" :close="close">
    <template #icon>
      <a-tooltip title="上传文件">
        <CloudUploadOutlined class="orange" />
      </a-tooltip>
    </template>
    <Form ref="FormRef" :items="toolbarItems.uploadFileItem({ formData, uploadOk })" :data="formData"
      :labelCol="{ span: 4 }" />
  </Modal>
</template>

<script setup>
import { ref, reactive, computed } from 'vue'
import { useStore } from 'vuex'
import { Form, Modal } from '@/components'
import { toolbarItems } from '../../form_items'

const props = defineProps({
  path: { type: Array, default: () => [] },
})
const emits = defineEmits(['ok'])
const FormRef = ref(null)
const store = useStore()
const appInfo = computed(() => store.state.appInfo)
const formData = reactive({})
const after = read => {
  read()
  const { path } = props
  const { applicationId: libraryId, appName } = appInfo.value
  Object.assign(formData, {
    libraryId,
    appName,
    parentFolder: path[path.length - 1]?.folderName,
    path: path.map(m => m.folderName).join(' / '),
  })
}
const uploadOk = ({ fileId }) => {
  formData.fileId = fileId
  emits('ok')
}
const close = () => {
  FormRef.value?.Form.resetFields()
}
</script>

<style scoped lang="less"></style>
