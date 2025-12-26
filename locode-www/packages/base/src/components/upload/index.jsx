import './style.less'
import { useState } from 'react'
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
}) => {
    const { config: { UPLOAD_SIZE, UPLOAD_IMAGE_SUFFIX, UPLOAD_IMAGE_TYPE } } = zustand.getState()
    const [list, setList] = useState([])
    const accept = listType !== 'text' ? UPLOAD_IMAGE_SUFFIX : ''
    const before = ({ size, type }) => {
        // setList([])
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
    const change = (res) => {
        // const { status, response } = file
        // if (['uploading', 'removed'].includes(status)) return
        // if (status === 'done') {
        // if (response.code === 0) {
        //     // list.value = [file]
        //     message.success('上传成功')
        // } else {
        //     // list.value.pop()
        //     message.error('上传失败')
        // }
        // }
    }
    const submit = async ({ file }) => {
        const formData = new FormData()
        formData.append('file', file)
        const { code } = await fileApi.whole({
            libraryId: osId,
            folderPath: path,
            fileName: file.name,
            formData,
        })
    }

    return (
        <Upload
            fileList={list}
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