import axios from 'axios'
import { message, notification, Tag } from 'antd'
import zustand from '@/zustand'
import { authApi } from '@/api'
import { getCache } from '@/utils'
import { Icons } from '@/components'

const { config: { CATCH_CODES }, logout } = zustand.getState()

axios.interceptors.request.use(res => {
    res.headers['Accept-Language'] = 'zh-CN'
    const token = localStorage.getItem('accessToken_lc')
    if (token) {
        res.headers['x-auth-token'] = token
        // res.params = {
        //     ...(res.params ?? {}),
        //     accessToken: token,
        // }
    }
    return res
})
axios.interceptors.response.use(res => {
    const { config, headers, data: { code, data, message: msg } = {} } = res
    if (headers['x-auth-token']) {
        localStorage.setItem('accessToken_lc', headers['x-auth-token'])
    }
    if (code && code !== 0) {
        if (code === 302) {
            autoLogin()
            return
        }
        resPrompt({
            response: {
                config,
                status: code,
                statusText: data?.originMessage,
            },
            message: msg,
        })
    }
    return res.data
}, e => {
    if ([401, 302].includes(e?.status)) {
        autoLogin()
    } else {
        resPrompt(e)
    }
    return e?.response?.data
})

let autoShake = false
const autoLogin = async () => {
    if (autoShake) return
    autoShake = true
    setTimeout(() => autoShake = false, 2000)
    const { loginName } = getCache('currentUser_lc')
    const user = getCache('saveMe_lc')
    if (user[loginName]) {
        const { userCode, accessToken, loginSource } = user[loginName]
        message.loading('登录已失效，即将自动登录...', 2, async () => {
            const { code, data } = await authApi.autoLogin({
                userCode,
                accessToken,
                loginSource,
            })
            debugger
            if (code === 0) {
                message.loading('自动登录成功，即将刷新...', 1, () => location.reload())
                return
            }
            message.error('自动登录失败')
            logout()
        })
    } else {
        message.error('登录已失效')
        logout()
    }
}
const resPrompt = e => {
    const { config, status, statusText } = e?.response ?? {}
    const { method, url, params, data } = config ?? {}
    if (CATCH_CODES.includes(status)) {
        notification.error({
            icon: <Icons.ExclamationCircleOutlined style={{ color: '#dc4446' }} />,
            title: (<>请求错误<Tag color="#ff0000" style={{ marginLeft: 10 }}>{status}</Tag></>),
            description: (
                <div className="request_prompt">
                    <div>
                        <label>地址：</label>
                        <div className={method}>{url}</div>
                    </div>
                    <div>
                        <label>参数：</label>
                        <div>{params && `${JSON.stringify(params)}、`}{data instanceof FormData ? 'FileData' : data}</div>
                    </div>
                    <div>
                        <label>说明：</label>
                        <div>{e?.message ?? ''}<br />{statusText}</div>
                    </div>
                </div>
            ),
        })
    } else {
        message.error({
            icon: ' ',
            content: (
                <>
                    <Tag color="#ff0000">{status}</Tag>
                    <span style={{ marginLeft: 10 }}>{statusText ?? e?.message}</span>
                </>
            ),
        })
    }
}