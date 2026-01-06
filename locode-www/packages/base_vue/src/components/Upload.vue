<template>
    <a-upload v-bind="attrs" :accept="accept" :listType="listType" :maxCount="maxCount" :beforeUpload="before"
        :customRequest="submit" @preview="preview">
        <a-button v-if="listType === 'text'">{{ text }}</a-button>
        <template v-else>{{ text }}</template>
    </a-upload>
    <Modal ref="ImageRef" :attrs="{ footer: null, bodyStyle: { textAlign: 'center' } }">
        <a-image style="max-height: 90vh;" :src="view" :preview="false" />
    </Modal>
</template>

<script setup>
import { ref, defineProps } from 'vue'
import { useStore } from 'vuex'
import { message } from 'ant-design-vue'
import { fileApi } from '@/api'
import { Modal } from '@/components'

const props = defineProps({
    attrs: { type: Object, default: {} },
    text: { type: String, default: '上传' },
    listType: { type: String, default: 'text' },
    maxCount: { type: Number, default: 1 },
    osId: { type: String, default: '', required: true },
    path: { type: String, default: '', required: true },
    ok: { type: Function, default: () => null },
})
const ImageRef = ref(null)
const store = useStore()
const { UPLOAD_SIZE, UPLOAD_IMAGE_SUFFIX, UPLOAD_IMAGE_TYPE } = store.state.config
const accept = props.listType !== 'text' ? UPLOAD_IMAGE_SUFFIX : ''
const view = ref('')
const before = file => {
    const { osId, path, listType } = props
    const { size, type } = file
    if (!osId || !path) {
        message.error('组件参数osId或path为空，暂无上传权限')
        return false
    }
    if (size / 1024 / 1024 > UPLOAD_SIZE) {
        message.error(`文件大小不能超过${UPLOAD_SIZE}MB`)
        return false
    }
    if (listType !== 'text' && !UPLOAD_IMAGE_TYPE.includes(type)) {
        message.error(`必须上传${UPLOAD_IMAGE_SUFFIX}格式的文件`)
        return false
    }
    return true
}
const submit = async ({ file, onProgress, onSuccess, onError }) => {
    try {
        const { osId, path, ok } = props
        const formData = new FormData()
        formData.append('file', file)
        const { code, data: { fileId } } = await fileApi.whole({
            libraryId: osId,
            folderPath: path,
            fileName: file.name,
            formData,
        }, onProgress)
        if (code === 0) {
            onSuccess()
            ok(fileId)
            message.success('上传成功')
        } else {
            onError()
            message.error('上传失败')
        }
    } catch (e) {
        onError(e)
        message.error('上传失败')
    }
}
const preview = async ({ url, preview, originFileObj }) => {
    if (props.listType === 'text') return
    if (!url && !preview) {
        preview = await new Promise((resolve, reject) => {
            const reader = new FileReader()
            reader.readAsDataURL(originFileObj)
            reader.onload = () => resolve(reader.result)
            reader.onerror = error => reject(error)
        })
    }
    view.value = url ?? preview
    ImageRef.value.open()
}
</script>

<style scoped lang="less">
.upload_div {
    display: flex;

    .ant-image {
        width: 100px;
        height: 100px;
        border-radius: 50%;
        overflow: hidden;
        margin-right: 10px;
    }
}
</style>