import './style.less'
import { message, Upload, Button } from 'antd'
import zustand from '@/zustand'
import { fileApi } from '@/api'

export default ({
    osId,
    path,
    text = '上传',
    listType = 'text',
    maxCount = 1,
    multiple = false,
    ok = () => null,
}) => {
    const { config: { UPLOAD_SIZE, UPLOAD_IMAGE_SUFFIX, UPLOAD_IMAGE_TYPE } } = zustand.getState()
    const accept = listType !== 'text' ? UPLOAD_IMAGE_SUFFIX : ''
    const before = ({ size, type }) => {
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
    const submit = async ({ file, onProgress, onSuccess }) => {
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
        }
    }

    return (
        <Upload
            accept={accept}
            listType={listType}
            maxCount={maxCount}
            multiple={multiple}
            beforeUpload={before}
            customRequest={submit}
        >
            {listType === 'text' ? <Button>{text}</Button> : text}
        </Upload>
    )
}