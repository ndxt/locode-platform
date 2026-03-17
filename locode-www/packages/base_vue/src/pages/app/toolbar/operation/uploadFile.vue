<template>
  <Modal title="上传文件" :footer="false" :before="before" :after="after">
    <template #icon>
      <a-tooltip :title="useUpload ? '上传文件' : '请先进入子文件夹后再上传'">
        <UploadOutlined class="blue" :class="{ ban: !useUpload }" />
      </a-tooltip>
    </template>
    <Form :items="toolbarItems.addFileItem({ formData, uploadOk })" :data="formData" :labelCol="{ span: 5 }" />
  </Modal>
</template>

<script setup>
import { reactive, computed } from 'vue'
import { useStore } from 'vuex'
import { Form, Modal } from '@/components'
import { toolbarItems } from '../../form_items'

const props = defineProps({
  path: { type: Array, default: () => [] },
})
const emits = defineEmits(['ok'])
const store = useStore()
const appInfo = computed(() => store.state.appInfo)
const useUpload = computed(() => props.path.length > 1)
const formData = reactive({})
const before = async () => {
  if (!useUpload.value) return
  return true
}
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
</script>

<style scoped lang="less"></style>
