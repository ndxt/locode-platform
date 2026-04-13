import axios from 'axios'
import { h } from 'vue'
import store from '@/store'
import { message, notification, Tag } from 'ant-design-vue'
import { ExclamationCircleOutlined } from '@ant-design/icons-vue'
import { authApi } from '@/api'
import { getCache, setCache } from '@/utils'
// import { Icons } from '@/components'

const { config: { CATCH_CODES } } = store.state

const apiPrefix = import.meta.env.VITE_API_PREFIX

axios.interceptors.request.use(res => {
    // 云端部署时，将 /apis 前缀替换为环境变量中配置的前缀（如 /locode/v2/api）
    if (apiPrefix && res.url?.startsWith('/apis')) {
        res.url = res.url.replace('/apis', apiPrefix)
    }
    res.headers['Accept-Language'] = 'zh-CN'
    const token = getCache('accessToken')
    if (token) {
        console.log('请求头 token: ', token)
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
    const token = headers['x-auth-token']
    if (token) {
        console.log('响应头 token: ', token)
        setCache('accessToken', token)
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
    const loginName = getCache('userInfo')?.loginName
    const user = getCache('saveMe')
    if (user[loginName]) {
        const { userCode, username, loginSource } = user[loginName]
        message.loading('登录已失效，即将自动登录...', 2, async () => {
            const { code, data, message: msg } = await authApi.autoLogin({
                userCode,
                username,
                loginSource,
                accessToken: getCache('accessToken'),
            })
            if (code === 0) {
                // setCache('accessToken', data.lastAccessToken)
                message.loading('自动登录成功，即将刷新...', 1, () => location.reload())
            }
        })
    } else {
        message.loading('登录已失效，即将返回登录页...', 2, () => store.dispatch('logout'))
    }
}
const resPrompt = e => {
    const { config, status, statusText } = e?.response ?? {}
    const { method, url, params, data } = config ?? {}
    if (CATCH_CODES.includes(status)) {
        const color = { get: 'blue', post: 'green', put: 'orange', delete: 'red' }
        notification.error({
            style: { width: '600px' },
            icon: () => h(ExclamationCircleOutlined, { class: 'red' }),
            message: () =>
                h('div', { style: { display: 'flex', alignItems: 'center' } }, [
                    h('span', '请求错误'),
                    h(Tag, { color: 'red', bordered: false, style: { fontSize: '14px', marginLeft: '10px' } }, () => status),
                    h(Tag, { color: color[method], bordered: false }, () => method.toUpperCase()),
                ]),
            description: () =>
                h('div', { class: 'request_prompt' }, [
                    h('div', [
                        h('label', '地址：'),
                        h('div', url),
                    ]),
                    h('div', [
                        h('label', '参数：'),
                        h('div', (params ? JSON.stringify(params) : '') + (data instanceof FormData ? 'FileData' : data ?? '')),
                    ]),
                    h('div', [
                        h('label', '说明：'),
                        h('div', [
                            h('div', e?.message ?? ''),
                            h('div', statusText),
                        ]),
                    ]),
                ]),
        })
    } else {
        message.error({
            icon: () => ' ',
            content: () =>
                h('div', [
                    h(Tag, { color: 'red', bordered: false }, () => status),
                    h('span', statusText ?? e?.message),
                ]),
        })
    }
}
