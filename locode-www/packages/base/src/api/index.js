import axios from 'axios'
import { requestFormData } from '@/utils'

const auth = '/apis/sys/auth'
export const authApi = {
    currentUser: () => axios.get(`${auth}/currentUser`),
    login: (data = {}) => axios.post(`${auth}/login`, data),
    loginInfo: () => axios.get(`${auth}/loginInfo`),
    autoLogin: (data = {}) => axios.post(`${auth}/autoLogin`, data),
    logout: (data = {}) => axios.post(`${auth}/logout`, data),
    captcha: (data = {}) => axios.get(`${auth}/captcha?rand=${Math.random()}`, { responseType: 'blob' }),
    sendVerify: (data = {}) => axios.post(`${auth}/sendVerifyCode`, data),
}

const user = '/apis/sys/user'
export const userApi = {
    checkId: (userId = '') => axios.get(`${user}/checkId/${userId}`),
    register: (data = {}) => axios.post(`${user}/register`, data),
    resetPassword: (data = {}) => axios.put(`${user}/resetPassword`, data),
    listTenant: () => axios.get(`${user}/listTenant`),
}

const org = '/apis/sys/org'
export const orgApi = {
    list: ({ params, page, sort } = {}) => {
        return axios.get(`${org}/list/unit`, { params, page, sort })
    },
}