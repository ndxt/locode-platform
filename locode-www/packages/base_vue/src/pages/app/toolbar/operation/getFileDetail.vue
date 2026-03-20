<template>
  <Modal title="文件详情" :width="750" :footer="false" :after="after">
    <template #icon>
      <div>详情</div>
    </template>
    <a-descriptions :column="2" :labelStyle="{ width: '80px' }">
      <a-descriptions-item label="应用名称">{{ appInfo.appName }}</a-descriptions-item>
      <a-descriptions-item label="文件路径">{{ info.path }}</a-descriptions-item>
      <a-descriptions-item label="文件ID">{{ info.fileId }}</a-descriptions-item>
      <a-descriptions-item label="文件名">{{ info.fileName }}</a-descriptions-item>
      <a-descriptions-item label="文件大小">{{ `${(info.fileSize / 1024).toFixed(0)}KB` }}</a-descriptions-item>
      <a-descriptions-item label="文件类型">{{ info.fileType }}</a-descriptions-item>
      <a-descriptions-item label="文件状态">
        <a-tag :bordered="false" :color="fileState[info.fileState].color">
          {{ fileState[info.fileState].text }}
        </a-tag>
      </a-descriptions-item>
      <a-descriptions-item label="创建时间">{{ info.createTime }}</a-descriptions-item>
      <a-descriptions-item label="MD5">{{ info.fileMd5 }}</a-descriptions-item>
      <a-descriptions-item label="下载次数">{{ info.downloadTimes }}</a-descriptions-item>
    </a-descriptions>
  </Modal>
</template>

<script setup>
import { ref, computed } from 'vue'
import { useStore } from 'vuex'
import { fileApi } from '@/api'
import { Modal } from '@/components'

const props = defineProps({
  row: Object,
  path: Array,
})
const store = useStore()
const appInfo = computed(() => store.state.appInfo)
const info = ref({})
const fileState = {
  C: { text: '正在上传', color: 'orange' },
  N: { text: '正常', color: 'blue' },
  Z: { text: '空文件', color: '' },
  F: { text: '上传失败', color: 'red' },
}
const after = async read => {
  const { row, path } = props
  const { code, data } = await fileApi.get(row.fileId)
  if (code === 0) {
    Object.assign(info.value, data, { path: path.map(m => m.folderName).join(' / ') })
  }
  read()
}
</script>

<style scoped lang="less"></style>
