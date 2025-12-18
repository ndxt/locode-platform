import './style.less'
import { useState, useEffect, useImperativeHandle } from 'react'
import { Image } from 'antd'
import { authApi } from '@/api'

export default ({ ref }) => {
    const [captcha, setCaptcha] = useState(null)
    const getCaptcha = async () => {
        const { data } = await authApi.captcha()
        if (data) {
            setCaptcha(URL.createObjectURL(data))
        }
    }

    useEffect(() => {
        getCaptcha()
    }, [])
    useImperativeHandle(ref, () => {
        return { getCaptcha }
    })

    return (
        <Image src={captcha} width={60} preview={false} style={{ cursor: 'pointer' }} onClick={getCaptcha} />
    )
}