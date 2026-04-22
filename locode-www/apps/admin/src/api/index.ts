import { http } from '@/api/core';
import type { ApiParams, LdapSyncData, OrgUnitParams } from './types';

const auth = '/apis/sys/auth';
const app = '/apis/app/info';
const personal = '/apis/sys/person';
const user = '/apis/sys/user';
const tenant = '/apis/sys/tenant';
const ldap = '/apis/sys/ldap';
const org = '/apis/sys/org';

export const authApi = {
  currentUser: () => http.get(`${auth}/currentUser`),
  loginInfo: () => http.get(`${auth}/loginInfo`),
  login: (data: ApiParams) => http.post(`${auth}/login`, data),
  autoLogin: (data: ApiParams) => http.post(`${auth}/autoLogin`, data),
  logout: () => http.post(`${auth}/logout`),
  userPower: (topUnit: string) => http.get(`${auth}/userPower/${topUnit}`),
  sendVerifyCode: (data: ApiParams) => http.post(`${auth}/sendVerifyCode`, data),
  captcha: () => http.get(`${auth}/captcha?rand=${Math.random()}`, { responseType: 'blob' }),
};

export const ldapApi = {
  list: (params: ApiParams) => http.get(`${ldap}/list/${params.topUnit}`, { params }),
  listCanLogin: () => http.get(`${ldap}/listCanLogin`),
  login: (data: ApiParams) => http.post(`${ldap}/login`, data),
  add: (data: ApiParams) => http.post(`${ldap}`, data),
  set: (data: ApiParams) => http.put(`${ldap}`, data),
  sync: (data: LdapSyncData) => http.post(`${ldap}/sync/${data.id}`, data),
  remove: (id: string) => http.delete(`${ldap}/${id}`),
};

export const orgApi = {
  listUnit: (params: ApiParams) => http.get(`${org}/list/unit`, { params }),
  getUnit: (params: OrgUnitParams) => http.get(`${org}/unit/${params.unitCode}`, { params }),
  addUnit: (data: ApiParams) => http.post(`${org}/unit`, data),
  setUnit: (data: ApiParams) => http.put(`${org}/unit`, data),
  removeUnit: (unitCode: string) => http.delete(`${org}/unit/${unitCode}`),
  listUnitUser: (params: OrgUnitParams) =>
    http.get(`${org}/unitUsers/${params.topUnit}/${params.unitCode}`, { params }),
  addUserUnit: (data: ApiParams) => http.post(`${org}/userUnit`, data),
  setUserUnit: (data: ApiParams) => http.put(`${org}/userUnit`, data),
  removeUserUnit: (userUnitId: string) => http.delete(`${org}/userUnit/${userUnitId}`),
  applyList: (params: ApiParams) => http.get(`${org}/list/apply`, { params }),
  inviteUser: (data: ApiParams) => http.post(`${org}/inviteUser`, data),
  cancelInvite: (data: ApiParams) => http.post(`${org}/cancelInvite`, data),
};

export const appApi = {
  get: (applicationId: string) => http.get(`${app}/${applicationId}`),
};

export const personalApi = {
  getAppSet: (applicationId = 'locode') => http.get(`${personal}/appSet/${applicationId}`),
  setAppSet: (data: ApiParams) => http.post(`${personal}/appSet/${String(data.applicationId ?? 'locode')}`, data),
  register: (data: ApiParams) => http.post(`${personal}/register`, data),
  resetPassword: (data: ApiParams) => http.put(`${personal}/resetPassword`, data),
};

export const userApi = {
  list: (params: ApiParams) => http.get(`${user}`, { params }),
  get: (params: ApiParams) => http.get(`${user}/get/${params.userCode}`, { params }),
  remove: (params: ApiParams) => http.delete(`${user}/remove/${params.topUnit}/${params.userCode}`),
  listTenant: () => http.get(`${user}/listTenant`),
  exactQueryUser: (params: ApiParams) => http.get(`${user}/exactQueryUser`, { params }),
};

export const tenantApi = {
  get: (topUnit: string) => http.get(`${tenant}/${topUnit}`),
};
