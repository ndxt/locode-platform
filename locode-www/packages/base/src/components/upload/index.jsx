import './style.less'
import { useState } from 'react'
import { message, Upload, Button } from 'antd'
import zustand from '@/zustand'
import { fileApi } from '@/api'
// import { Icons } from '@/components'

export default ({
    text = '上传',
    listType = 'text',
    maxCount = 1,
    multiple = false,
}) => {
    const { config: { UPLOAD_SIZE, UPLOAD_IMAGE_SUFFIX, UPLOAD_IMAGE_TYPE } } = zustand.getState()
    const [list, setList] = useState([])
    // const headers = { 'x-auth-token': localStorage.getItem('accessToken_lc') ?? '' }
    const accept = listType !== 'text' ? UPLOAD_IMAGE_SUFFIX : ''
    const before = ({ size, type }) => {
        // setList([])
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
    const upload = async ({ file }, info) => {
        const res = await fileApi.whole(file)
    }
    const change = ({ file }) => {
        const { status, size, type, response } = file
        if (status === 'removed') return
        if (size / 1024 / 1024 > UPLOAD_SIZE || (listType !== 'text' && !UPLOAD_IMAGE_TYPE.includes(type))) {
            // list.value.pop()
            return
        }
        if (status === 'done' && response) {
            debugger
            // if (response.code === 0) {
            //     // list.value = [file]
            //     message.success('上传成功')
            // } else {
            //     // list.value.pop()
            //     message.error('上传失败')
            // }
        }
    }

    return (
        <Upload
            customRequest={upload}
            fileList={list}
            accept={accept}
            listType={listType}
            maxCount={maxCount}
            multiple={multiple}
            beforeUpload={before}
            onChange={change}
        >
            {listType === 'text' ? <Button>{text}</Button> : text}
        </Upload>
    )
}