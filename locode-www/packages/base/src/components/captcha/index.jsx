import './style.less'
import { useState, useEffect, useImperativeHandle } from 'react'
import { Image } from 'antd'
import { authApi } from '@/api'

export default ({ ref }) => {
    const [captcha, setCaptcha] = useState(null)
    const getCaptcha = async () => {
        const { request, data } = await authApi.captcha()
        const accessToken = request.getResponseHeader('x-auth-token')
        if (accessToken) {
            localStorage.setItem('accessToken-locode', accessToken)
        }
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