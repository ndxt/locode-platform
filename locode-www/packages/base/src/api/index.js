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
    sendVerifyCode: (data = {}) => axios.post(`${auth}/sendVerifyCode`, data),
}

const user = '/apis/sys/user'
export const userApi = {
    checkId: (userId = '') => axios.get(`${user}/checkId/${userId}`),
    create: (data = {}) => axios.post(`${user}/create`, data),
    register: (data = {}) => axios.post(`${user}/register`, data),
    get: (userCode = '') => axios.get(`${user}/get/${userCode}`),
    updateSelf: (data = {}) => axios.put(`${user}/updateSelf`, data),
    changeLoginName: (data = {}) => axios.put(`${user}/changeLoginName`, data),
    changePhone: (data = {}) => axios.put(`${user}/changePhone`, data),
    changeEmail: (data = {}) => axios.put(`${user}/changeEmail`, data),
    resetPassword: (data = {}) => axios.put(`${user}/resetPassword`, data),
    changePassword: (data = {}) => axios.put(`${user}/changePassword`, data),
    changeUserPassword: (data = {}) => axios.put(`${user}/changeUserPassword`, data),
    listTenant: () => axios.get(`${user}/listTenant`),
    blankOut: () => axios.post(`${user}/blankOut`),
    remove: (topUnit = '', userCode = '') => axios.delete(`${user}/remove/${topUnit}/${userCode}`),
}

const file = '/apis/file'
export const fileApi = {
    preview: (fileId = '') => axios.get(`${file}/download/preview/${fileId}`),
    download: (fileId = '') => `${file}/download/file/${fileId}`,
    whole: (data = {}) => {
        const formData = new FormData()
        formData.append('file', data)
        return axios.post(`${file}/upload/whole`, formData)
    },
}