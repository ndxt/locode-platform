import axios from 'axios'
import { message, notification } from 'antd'
// import { checkLogin } from '../components/commons/utils'

axios.interceptors.request.use(res => {
    res.headers['Accept-Language'] = 'zh-CN'
    const accessToken = localStorage.getItem('accessToken-locode')
    if (accessToken) {
        res.headers['x-auth-token'] = accessToken
        res.params = {
            ...res.params ?? {},
            accessToken,
        }
    }
    if ((res.method === 'get' || typeof res.data === 'string') && !res.headers['Content-Type']) {
        res.data = res.data ?? {}
        res.headers['Content-Type'] = 'application/x-www-form-urlencoded;charset=UTF-8'
    }
    //   if (window.$PutDelConvertPost) {
    //     const method = res.method.toLowerCase()
    //     if (['put', 'delete'].includes(method)) {
    //       res.method = 'post'
    //       res.headers['X-HTTP-Method-Override'] = method
    //     }
    //   }
    return res
})

axios.interceptors.response.use(async res => {
    // await checkLogin(res)
    if (![0, 2].includes(res.data.code) && res.request.responseType !== 'blob') {
        requestPrompt({
            response: {
                config: res.config,
                status: res.data.code,
                statusText: '执行错误',
            },
            message: res.data.message
        }, true)
    }
    return res
}, e => {
    const { url } = e?.response?.config || {}
    if (url.indexOf('/logout') !== -1) {
        return Promise.resolve(e)
    }
    if (JSON.stringify(e).indexOf('401') !== -1) {
        message.error('您暂无权限查看')
        return Promise.resolve(e)
    }
    requestPrompt(e)
    return Promise.resolve(e)
})

const requestPrompt = e => {
    const { config, status, statusText } = e?.response || {}
    const { url, params, data, method } = config || {}
    const list = [
        { label: '请求地址', text: url },
        { label: '请求参数', text: (<div className="more">{JSON.stringify(params || {})}<br />{data || ''}</div>) },
        { label: '请求方式', text: method },
        { label: '错误代码', text: status },
        { label: '错误说明', text: statusText },
        { label: '错误详情', text: (<div className="more">{e?.message || ''}</div>) },
    ]
    notification.error({
        style: { width: '600px' },
        placement: 'bottomRight',
        bottom: 0,
        title: '请求错误，请联系开发人员',
        description: (
            <div className="request_prompt">
                {list.map((v, i) => (
                    <div key={i}>
                        <label>{v.label}：</label>{v.text}
                    </div>
                ))}
            </div>
        ),
    })
}

// requestPrompt({
//     response: {
//         config: {
//             url: '这是请求地址',
//             params: {
//                 a: '参数1',
//                 b: '参数2'
//             },
//             data: 'data 参数',
//             method: 'post'
//         },
//         status: '错误代码',
//         statusText: '错误说明',
//     },
//     message: '错误详情'
// })