import axios from 'axios';
import { requestFormData } from '@/utils';

const auth = '/apis/sys/auth';
export const authApi = {
  currentUser: () => axios.get(`${auth}/currentUser`),
  login: (data = {}) => axios.post(`${auth}/login`, data),
  loginInfo: () => axios.get(`${auth}/loginInfo`),
  autoLogin: (data = {}) => axios.post(`${auth}/autoLogin`, data),
  logout: (data = {}) => axios.post(`${auth}/logout`, data),
  captcha: (data = {}) =>
    axios.get(`${auth}/captcha?rand=${Math.random()}`, { responseType: 'blob' }),
  sendVerifyCode: (data = {}) => axios.post(`${auth}/sendVerifyCode`, data),
  userPower: (topUnit = '') => axios.get(`${auth}/userPower/${topUnit}`),
  userAppPower: (appId = '') => axios.get(`${auth}/power/${appId}`),
};

const user = '/apis/sys/user';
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
};

const org = '/apis/sys/org';
export const orgApi = {
  // applyList: ({ params, page, sort } = {}) => {
  //     return axios.get(`${org}/applyList`, { params: { ...params, ...page, ...sort } })
  // },
};

const tenant = '/apis/sys/tenant';
export const tenantApi = {
  listTopUnit: ({ params, page, sort } = {}) => {
    return axios.get(`${tenant}/listTopUnit`, { params: { ...params, ...page, ...sort } });
  },
};

const personal = '/apis/sys/personal';
export const personalApi = {
  getAppSet: (appId = '') => axios.get(`${personal}/appSet/${appId}`),
  setAppSet: (data = {}) => axios.post(`${personal}/appSet/${data.appId}`, data),
  applyList: (params = {}) => axios.get(`${personal}/applyList`, { params }),
  quitTenant: (data = {}) => axios.post(`${personal}/quitTenant`, data),
  cancelJoinTenant: (data = {}) => axios.post(`${personal}/cancelJoinTenant`, data),
  applyJoinTenant: (data = {}) => axios.post(`${personal}/applyJoinTenant`, data),
  replyTenant: (data = {}) => axios.put(`${personal}/replyTenant`, data),
  bindInfos: () => axios.get(`${personal}/bindInfos`),
};

const person = '/apis/sys/person';
export const personApi = {
  loginInfos: () => axios.get(`${person}/loginInfos`),
  cancelAutoLogin: (data = {}) => axios.post(`${person}/cancelJoinTenant`, data),
  deleteLoginInfo: (data = {}) => axios.delete(`${person}/loginInfo`, { data }),
};

const file = '/apis/file';
export const fileApi = {
  preview: (fileId = '') => axios.get(`${file}/download/preview/${fileId}`),
  download: (fileId = '') => `${file}/download/file/${fileId}`,
  whole: ({ libraryId, folderPath, fileName, formData }, onProgress = () => null) => {
    return axios.post(
      `${file}/upload/whole?libraryId=${libraryId}&folderPath=${folderPath}&fileName=${fileName}`,
      formData,
      {
        onUploadProgress: ({ loaded, total }) => {
          if (total) {
            const percent = Math.round((loaded * 100) / total);
            onProgress({ percent });
            console.log(`文件上传进度：${percent}%`);
          }
        },
      },
    );
  },
};
