<template>
    <a-upload v-bind="$attrs" v-model:fileList="fileList" :accept="accept" :listType="listType" :maxCount="maxCount"
        :beforeUpload="before" :customRequest="submit" @preview="preview" style="display: inline-block;">
        <a-button v-if="listType === 'text'">{{ text }}</a-button>
        <template v-else>{{ text }}</template>
    </a-upload>
    <Modal v-if="listType !== 'text'" ref="ImageRef" width="auto" :title="viewTitle" :footer="null"
        :bodyStyle="{ textAlign: 'center' }">
        <a-image style="max-height: 90vh;" :src="viewUrl" :preview="false" />
    </Modal>
</template>

<script setup>
import { ref, computed, onMounted, nextTick } from 'vue'
import { useStore } from 'vuex'
import { message } from 'ant-design-vue'
import { fileApi } from '@/api'
import { Modal } from '@/components'

const props = defineProps({
    value: { type: [String, Array], default: [] },
    text: { type: String, default: '上传' },
    listType: { type: String, default: 'text' },
    maxCount: { type: Number, default: 1 },
    libraryId: { type: String, default: '', required: true },
    folderPath: { type: String, default: '', required: true },
    ok: { type: Function, default: () => null },
})
const ImageRef = ref(null)
const store = useStore()
const topUnit = computed(() => store.getters.userInfo?.topUnit)
const { UPLOAD_SIZE, UPLOAD_IMAGE_SUFFIX, UPLOAD_IMAGE_TYPE } = store.state.config
const accept = props.listType !== 'text' ? UPLOAD_IMAGE_SUFFIX : ''
const fileList = ref([])
const viewUrl = ref('')
const viewTitle = ref('')
const reload = async () => {
    await nextTick()
    const { value } = props
    if (!value || !value.length) return
    fileList.value = []
    let list = value
    if (!Array.isArray(value)) list = [value]
    list.forEach(v => {
        fileApi.get(value).then(({ code, data: { fileId, fileName } }) => {
            if (code === 0) {
                fileList.value.push({
                    uid: fileId,
                    name: fileName,
                    status: 'done',
                    url: fileApi.preview(v),
                    thumbUrl: fileApi.preview(v),
                })
            }
        })
    })
}
const before = file => {
    const { libraryId, folderPath, listType } = props
    const { size, type } = file
    if (!libraryId || !folderPath) {
        message.error('组件参数libraryId或folderPath为空，暂无上传权限')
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
        const { libraryId, folderPath, ok } = props
        const formData = new FormData()
        formData.append('file', file)
        const { code, data } = await fileApi.whole(formData, {
            topUnit: topUnit.value,
            applicationId: libraryId,
            libraryId,
            folderPath,
            fileName: file.name,
        }, onProgress)
        if (code === 0) {
            onSuccess()
            ok(data)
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
const preview = async ({ url, name, preview, originFileObj }) => {
    if (props.listType === 'text') return
    if (!url && !preview) {
        preview = await new Promise((resolve, reject) => {
            const reader = new FileReader()
            reader.readAsDataURL(originFileObj)
            reader.onload = () => resolve(reader.result)
            reader.onerror = error => reject(error)
        })
    }
    viewUrl.value = url ?? preview
    viewTitle.value = name
    ImageRef.value.open()
}

onMounted(reload)
</script>

<style scoped lang="less"></style>