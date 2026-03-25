<template>
  <Modal :title="`${row ? '修改' : '新建'}文件夹`" :after="after" :submit="submit" :close="close">
    <template #icon>
      <div v-if="row">修改</div>
      <a-tooltip v-else title="新建文件夹">
        <FolderAddOutlined class="green" />
      </a-tooltip>
    </template>
    <Form ref="FormRef" :items="toolbarItems.setFolderItem" :data="formData" :disabled="loading"
      :labelCol="{ span: 4 }" />
  </Modal>
</template>

<script setup>
import { computed, reactive, ref } from 'vue'
import { message } from 'ant-design-vue'
import { useStore } from 'vuex'
import { folderApi } from '@/api'
import { Form, Modal } from '@/components'
import { toolbarItems } from '../../form_items'

const props = defineProps({
  row: Object,
  path: { type: Array, default: () => [] },
})
const emits = defineEmits(['ok'])
const store = useStore()
const appInfo = computed(() => store.state.appInfo)
const FormRef = ref(null)
const loading = ref(false)
const formData = reactive({})
const after = read => {
  read()
  const { row, path } = props
  const { applicationId: libraryId, appName } = appInfo.value
  const { folderId, readPower, writePower } = path[path.length - 1] || {}
  Object.assign(formData, {
    libraryId,
    appName,
    parentFolder: folderId,
    path: path.map(m => m.folderName).join(' / '),
    readPower: readPower || 'T',
    writePower: writePower || 'W',
  })
  if (row) {
    Object.assign(formData, row)
  }
}

const submit = async () => {
  await FormRef.value.Form.validateFields()
  loading.value = true
  const { code } = await (props.row ? folderApi.set(formData) : folderApi.add(formData))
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

<style scoped lang="less">
.green {
  font-size: 20px;
  cursor: pointer;
}
</style>
