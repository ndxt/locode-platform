import axios from 'axios';
import store from '@/store';
import { requestFormData } from '@/utils';

export { flowDefineApi, flowModuleApi, flowManagerApi, flowEngineApi } from './flow';

const auth = '/apis/sys/auth';
export const authApi = {
  currentUser: () => axios.get(`${auth}/currentUser`),
  login: (data = {}) => axios.post(`${auth}/login`, data),
  loginInfo: () => axios.get(`${auth}/loginInfo`),
  autoLogin: (data = {}) => axios.post(`${auth}/autoLogin`, data),
  logout: (data = {}) => axios.post(`${auth}/logout`, data),
  captcha: () => axios.get(`${auth}/captcha?rand=${Math.random()}`, { responseType: 'blob' }),
  sendVerifyCode: (data = {}) => axios.post(`${auth}/sendVerifyCode`, data),
  userPower: (topUnit = '') => axios.get(`${auth}/userPower/${topUnit}`),
  userAppPower: (applicationId = '') => axios.get(`${auth}/power/${applicationId}`),
};

const user = '/apis/sys/user';
export const userApi = {
  list: (params = {}) => axios.get(user, { params }, { data: params }),
  create: (data = {}) => axios.post(`${user}/create`, data),
  get: (params = {}) => axios.get(`${user}/get/${params.userCode}`, { params }),
  exactQueryUser: (params = {}) => axios.get(`${user}/exactQueryUser`, { params }),
  update: (data = {}) => axios.put(`${user}/update?topUnit=${data.topUnit}`, data),
  changeUserPassword: (data = {}) =>
    axios.put(`${user}/changeUserPassword?topUnit=${data.topUnit}`, data),
  listTenant: () => axios.get(`${user}/listTenant`),
  remove: (params = {}) => axios.delete(`${user}/remove/${params.topUnit}/${params.userCode}`),
};

const org = '/apis/sys/org';
export const orgApi = {
  listUnit: (params = {}) => axios.get(`${org}/list/unit`, { params }),
  listManagedUnit: (params = {}) => axios.get(`${org}/managedUnit`, { params }),
  listSubUnit: (params = {}) => axios.get(`${org}/subUnit`, { params }),
  getUnit: (params = {}) => axios.get(`${org}/unit/${params.unitCode}`, { params }),
  addUnit: (data = {}) => axios.post(`${org}/unit`, data),
  setUnit: (data = {}) => axios.put(`${org}/unit`, data),
  removeUnit: (unitCode = '') => axios.delete(`${org}/unit/${unitCode}`),
  listUnitUser: (params = {}) =>
    axios.get(`${org}/unitUsers/${params.topUnit}/${params.unitCode}`, { params }),
  listManagedUnitUser: (params = {}) => axios.get(`${org}/managedUnitUser`, { params }),
  listSubUnitUser: (params = {}) =>
    axios.get(`${org}/subUnitUser/${params.parentUnitCodes}`, { params }),
  addUserUnit: (data = {}) => axios.post(`${org}/userUnit`, data),
  setUserUnit: (data = {}) => axios.put(`${org}/userUnit`, data),
  removeUserUnit: (userUnitId = '') => axios.delete(`${org}/userUnit/${userUnitId}`),
  listUserUnit: (params = {}) => axios.get(`${org}/userUnits/${params.topUnit}/${params.userCode}`),
  inviteUser: (data = {}) => axios.post(`${org}/inviteUser`, data),
  cancelInvite: (data = {}) => axios.post(`${org}/cancelInvite`, data),
  applyList: (params = {}) => axios.get(`${org}/applyList`, { params }),
  acceptApply: (data = {}) => axios.post(`${org}/acceptApply`, data),
  rejectApply: (data = {}) => axios.post(`${org}/rejectApply`, data),
};

const tenant = '/apis/sys/tenant';
export const tenantApi = {
  list: (params = {}) => axios.get(`${tenant}/list`, { params }),
  get: (topUnit = '') => axios.get(`${tenant}/${topUnit}`),
  add: (data = {}) => axios.post(`${tenant}/`, data),
  remove: (data = {}) => axios.post(`${tenant}/blankOut`, data),
  transfer: (data = {}) => axios.post(`${tenant}/transferOwner`, data),
  config: (data = {}) => axios.post(`${tenant}/configResources`, data),
  listAdmin: (topUnit = '') => axios.get(`${tenant}/admin/${topUnit}`),
  setAdmin: (data = {}) => axios.post(`${tenant}/admin`, data),
  removeAdmin: (topUnit = '', userCode = '') =>
    axios.delete(`${tenant}/admin/${topUnit}/${userCode}`),
  listTopUnit: (params = {}) => axios.get(`${tenant}/listTopUnit`, { params }),
};

const group = '/apis/sys/group';
export const groupApi = {
  list: (params = {}) => axios.get(`${group}/${params.groupId}`, { params }),
  add: (data = {}) => axios.post(group, data),
  set: (data = {}) => axios.put(group, data),
  handover: (data = {}) => axios.post(`${group}/handover`, data),
  remove: (params = {}) =>
    axios.delete(`${group}/${params.groupId}/${params.userCode}`, { params }),
};

const personal = '/apis/sys/person';
export const personalApi = {
  checkId: (userId = '') => axios.get(`${personal}/checkId/${userId}`),
  register: (data = {}) => axios.post(`${personal}/register`, data),
  updateSelf: (data = {}) => axios.put(`${personal}/updateSelf`, data),
  changeLoginName: (data = {}) => axios.put(`${personal}/changeLoginName`, data),
  changePhone: (data = {}) => axios.put(`${personal}/changePhone`, data),
  changeEmail: (data = {}) => axios.put(`${personal}/changeEmail`, data),
  changePassword: (data = {}) => axios.put(`${personal}/changePassword`, data),
  resetPassword: (data = {}) => axios.put(`${personal}/resetPassword`, data),
  getAppSet: (applicationId = 'locode') => axios.get(`${personal}/appSet/${applicationId}`),
  setAppSet: (data = {}) =>
    axios.post(`${personal}/appSet/${data?.applicationId || 'locode'}`, data),
  applyList: (params = {}) => axios.get(`${personal}/applyList`, { params }),
  cancelJoinTenant: (data = {}) => axios.post(`${personal}/cancelJoinTenant`, data),
  applyJoinTenant: (data = {}) => axios.post(`${personal}/applyJoinTenant`, data),
  acceptTenant: (data = {}) => axios.post(`${personal}/acceptTenant`, data),
  rejectTenant: (data = {}) => axios.post(`${personal}/rejectTenant`, data),
  quitTenant: (params = {}) => axios.delete(`${personal}/exitTenant`, { params }),
  blankOut: () => axios.post(`${personal}/blankOut`),
  bindInfos: () => axios.get(`${personal}/bindInfos`),
  loginInfos: () => axios.get(`${personal}/loginInfos`),
  cancelAutoLogin: (data = {}) => axios.put(`${personal}/closeAutoLogin`, data),
  deleteLoginInfo: (loginSource = '') => axios.delete(`${personal}/loginInfo/${loginSource}`),
};

const power = '/apis/sys/power';
export const powerApi = {
  listRole: (params = {}, banDefault) =>
    axios.get(`${power}/topUnitRole/${params.topUnit}`, { params }).then(({ code, data }) => {
      if (banDefault) {
        data = data.filter(f => f.roleType !== 'F');
      } else {
        data.forEach((v, i) => {
          if (v.roleType === 'F') {
            data.unshift(...data.splice(i, 1))
          }
        })
      }
      return { code, data };
    }),
  listAppRole: (params = {}) => axios.get(`${power}/appRole/${params.applicationId}`, { params }),
  getRole: (params = {}) => axios.get(`${power}/role/${params.roleCode}`, { params }),
  addRole: (data = {}) => axios.post(`${power}/role`, data),
  setRole: (data = {}) => axios.put(`${power}/role`, data),
  removeRole: (roleCode = '') => axios.delete(`${power}/role/${roleCode}`),
  listRoleUser: (params = {}) => axios.get(`${power}/roleUser/${params.roleCode}`, { params }),
  listUserRole: (params = {}) => axios.get(`${power}/userRole/${params.userCode}`, { params }),
  addUserRole: (data = {}) => axios.post(`${power}/userRole`, data),
  removeUserRole: (userCode = '', roleCode = '') =>
    axios.delete(`${power}/userRole/${userCode}/${roleCode}`),
  listRolePower: (params = {}) => axios.get(`${power}/rolePower/${params.roleCode}`, { params }),
  addRolePower: (data = {}) => axios.post(`${power}/rolePower`, data),
  removeRolePower: (roleCode = '', optApiId = '') =>
    axios.delete(`${power}/rolePower/${roleCode}/${optApiId}`),
  listApiPower: (params = {}) => axios.get(`${power}/rolePower/api/${params.optApiId}`, { params }),
};

const log = '/apis/sys/log';
export const logApi = {
  list: (params = {}) => axios.get(log, { params }),
  get: (logId = '') => axios.get(`${log}/${logId}`),
  remove: (beginDate = '') => axios.delete(`${log}/delete/${beginDate}`),
};

const ldap = '/apis/sys/ldap';
export const ldapApi = {
  list: (params = {}) => axios.get(`${ldap}/list/${params.topUnit}`),
  listCanLogin: () => axios.get(`${ldap}/listCanLogin`),
  login: (data = {}) => axios.post(`${ldap}/login`, data),
  add: (data = {}) => axios.post(ldap, data),
  sync: (data = {}) => axios.post(`${ldap}/sync/${data.id}`, data),
  get: (params = {}) => axios.get(`${ldap}/${params.catalogCode}`, { params }),
  set: (data = {}) => axios.put(ldap, data),
  remove: (id = '') => axios.delete(`${ldap}/${id}`),
};

const calendar = '/apis/sys/calendar';
export const calendarApi = {
  get: (params = {}) => axios.get(`${calendar}/month/${params.topUnit}`, { params }),
  add: (data = {}) => axios.post(`${calendar}/save`, data),
  remove: (topUnit = '', sCurDate = '') => axios.delete(`${calendar}/${topUnit}/${sCurDate}`),
};

const mobile = '/apis/app/apk';
export const mobileApi = {
  list: (params = {}) => axios.get(`${mobile}/list/${params.applicationId}`, { params }),
  add: (data = {}) => axios.post(mobile, data),
  remove: (id = '') => axios.delete(`${mobile}/${id}`),
};

const library = '/apis/file/info/library';
export const libraryApi = {
  list: (params = {}) => axios.get(library, { params }),
  get: (libraryId = '') => axios.get(`${library}/${libraryId}`),
  add: (data = {}) => axios.post(library, data),
  set: (data = {}) => axios.put(library, data),
  remove: (libraryId = '') => axios.delete(`${library}/${libraryId}`),
};

const folder = '/apis/file/info/folder';
export const folderApi = {
  list: (folderId = '') => axios.get(`${folder}/${folderId}/files`),
  get: (folderId = '') => axios.get(`${folder}/${folderId}/sub`),
  add: (data = {}) => axios.post(folder, data),
  set: (data = {}) => axios.put(folder, data),
  remove: (folderId = '') => axios.delete(`${folder}/${folderId}`),
};

const file = '/apis/file';
export const fileApi = {
  get: (fileId = '') => axios.get(`${file}/info/file/${fileId}`),
  set: (data = {}) => axios.put(`${file}/info/file`, data),
  remove: (fileId = '') => axios.delete(`${file}/info/file/${fileId}`),
  preview: (fileId = '') => (fileId ? `${file}/download/preview/${fileId}` : ''),
  downloadFile: (fileId = '') => `${file}/download/file/${fileId}`,
  downloadFileBatch: ({ fileIds = [], fileName = '乐扣2批量文件' } = {}) => {
    if (!Array.isArray(fileIds) || fileIds.length === 0) return;
    const search = new URLSearchParams();
    fileIds.forEach((v) => search.append('fileIds', v));
    search.append('fileName', `${fileName}.zip`);
    return `${file}/download/batch?${search.toString()}`;
  },
  downloadFolder: ({ folderId = '', fileName = '乐扣2文件' } = {}) => {
    if (!folderId) return;
    const search = new URLSearchParams();
    search.append('fileName', `${fileName}.zip`);
    return `${file}/download/folder/${folderId}?${search.toString()}`;
  },
  // whole: (
  //   { libraryId, folderPath, fileName, formData, topUnit, applicationId },
  //   onProgress = () => null,
  // ) => {
  //   const params = new URLSearchParams({ libraryId, folderPath, fileName });
  //   if (topUnit) params.append('topUnit', topUnit);
  //   if (applicationId) params.append('applicationId', applicationId);
  //   return axios.post(`${file}/upload/whole?${params.toString()}`, formData, {
  //     onUploadProgress: ({ loaded, total }) => {
  //       if (total) {
  //         const percent = Math.round((loaded * 100) / total);
  //         onProgress({ percent });
  //       }
  //     },
  //   });
  // },

  whole: (formData, params, onProgress = () => null) => {
    return axios.post(`${file}/upload/whole`, formData, {
      params,
      onUploadProgress: ({ loaded, total }) => {
        if (total) {
          const percent = Math.round((loaded * 100) / total);
          onProgress({ percent });
          console.log(`文件上传进度：${percent}%`);
        }
      },
    });
  },
};

const service = '/apis/res/service';
export const serviceApi = {
  list: (params = {}) => axios.get(service, { params }),
  get: (serviceId = '') => axios.get(`${service}/${serviceId}`),
  add: (data = {}) => axios.post(service, data),
  set: (data = {}) => axios.put(service, data),
  soap: (params = {}) => axios.get(`${service}/soapnamespace`, { params }),
  test: (data = {}) => axios.post(`${service}/testConnect`, data),
  create: (data = {}) => axios.post(`${service}/createH2/${data.applicationId}`, data),
  remove: (serviceId = '') => axios.delete(`${service}/${serviceId}`),
};

const table = '/apis/res/table';
export const tableApi = {
  list: (params = {}) => axios.get(`${table}/list/${params.databaseId}`, { params }),
  get: (tableId = '') => axios.get(`${table}/${tableId}`),
  add: (data = {}) => axios.post(table, data),
  set: (data = {}) => axios.put(table, data),
  updateFromSql: (data = {}) => axios.post(`${table}/updateFromSql`, data),
  updateViewSql: (data = {}) => axios.post(`${table}/updateViewSql`, data),
  publish: (data = {}) => axios.post(`${table}/publish/${data.tableId}`, data),
  publishDatabase: (data = {}) => axios.post(`${table}/publishDatabase/${data.databaseId}`, data),
  publishModule: (data = {}) => axios.post(`${table}/publishModule/${data.moduleId}`, data),
  sql: (params = {}) => axios.get(`${table}/sql/${params.tableId}`, { params }),
  translate: (params = {}) => axios.get(`${table}/translate`, { params }),
  remove: (tableId = '') => axios.delete(`${table}/${tableId}`),
};

const meta = '/apis/res/meta';
export const metaApi = {
  listTable: (params = {}) => axios.get(`${meta}/tables/${params.databaseId}`, { params }),
  queryTable: (serviceId = '') => axios.get(`${meta}/database/${serviceId}`),
  getTable: (tableId = '') => axios.get(`${meta}/table/${tableId}`),
  setTable: (data = {}) => axios.put(`${meta}/table/${data.tableId}`, data),
  listField: (params = {}) => axios.get(`${meta}/columns/${params.tableId}`, { params }),
  setField: (data = {}) => axios.put(`${meta}/column/${data.tableId}/${data.columnName}`, data),
  listRel: (params = {}) => axios.get(`${meta}/relations/${params.tableId}`, { params }),
  getRel: (params = {}) => axios.get(`${meta}/reference/${params.tableId}/${params.columnName}`),
  addRel: (data = {}) => axios.post(`${meta}/relation`, data),
  setRel: (data = {}) => axios.put(`${meta}/relation`, data),
  removeRel: (relationId = '') => axios.delete(`${meta}/relation/${relationId}`),
  batchTableAttr: (data = {}) => axios.put(`${meta}/batchUpdateTable`, data),
  batchTableColumn: (data = {}) => axios.post(`${meta}/batchCreateColumn`, data),
  batchTableField: (data = {}) => axios.put(`${meta}/batchUpdateColumn`, data),
  batchRemoveField: (data = {}) => axios.put(`${meta}/batchRemoveColumn`, data),
};

const metaData = '/apis/res/data';
export const metaDataApi = {
  list: (params = {}) => axios.get(`${metaData}/${params.tableId}/list`, { params }),
  get: (tableId = '') => axios.get(`${metaData}/${tableId}`),
  set: (data = {}) => axios.put(`${metaData}/${data.tableId}`, data),
  add: (data = {}) => axios.post(`${metaData}/${data.tableId}`, data),
  remove: (tableId = '') => axios.delete(`${metaData}/${tableId}`),
};

const dict = '/apis/res/dict';
export const dictApi = {
  list: (params = {}) => axios.get(dict, { params }),
  get: (params = {}) => axios.get(`${dict}/${params.catalogCode}`, { params }),
  getDetail: (params = {}) => axios.get(`${dict}/details/${params.catalogCode}`, { params }),
  add: (data = {}) => axios.post(dict, data),
  set: (data = {}) => axios.put(`${dict}/${data.catalogCode}`, data),
  import: (data = {}) =>
    axios.post(`${dict}/fromExcel/${data.catalogCode}?topUnit=${data.topUnit}`, data.formData),
  export: (params = {}) => `${dict}/toExcel/${params.catalogCode}?topUnit=${params.topUnit}`,
  remove: (catalogCode = '') => axios.delete(`${dict}/${catalogCode}`),
};

const rule = '/apis/res/check';
export const ruleApi = {
  list: (params = {}) => axios.get(`${rule}/list`, { params }),
  listAll: (params = {}) => axios.get(`${rule}/listAll`, { params }),
  get: (ruleId = '') => axios.get(`${rule}/${ruleId}`),
  add: (data = {}) => axios.post(rule, data),
  set: (data = {}) => axios.put(rule, data),
  test: (data = {}) => axios.post(`${rule}/testFormula`, data),
  remove: (ruleId = '') => axios.delete(`${rule}/${ruleId}`),
};

const formula = '/apis/res/roleFormula';
export const formulaApi = {
  list: (params = {}) => axios.get(formula, { params }),
  get: (formulaCode = '') => axios.get(`${formula}/${formulaCode}`),
  add: (data = {}) => axios.post(formula, data),
  set: (data = {}) => axios.put(formula, data),
  remove: (formulaCode = '') => axios.delete(`${formula}/${formulaCode}`),
  listUser: (params = {}) => axios.get(`${formula}/calcUsers`, { params }),
  listUnit: (params = {}) => axios.get(`${formula}/calcUnits`, { params }),
};

const app = '/apis/app/info';
const applicationRuntimePath = '/locode/v2/applications';

function readLocodeCache() {
  try {
    return JSON.parse(localStorage.getItem('locode2_store') || '{}');
  } catch {
    return {};
  }
}

function buildApplicationRuntimeUrl(input = '', options = {}) {
  const appInfo = typeof input === 'object' && input ? input : { applicationId: input };
  const applicationId = appInfo.applicationId || appInfo.id;
  if (!applicationId) return '';

  const cache = readLocodeCache();
  const token = options.token || cache.accessToken;
  const topUnit =
    options.topUnit ||
    options.unit ||
    appInfo.topUnit ||
    cache.loginInfo?.topUnit ||
    cache.user?.topUnit;
  const params = new URLSearchParams({ applicationId });
  if (token) params.set('token', token);
  if (topUnit) params.set('unit', topUnit);
  return `${applicationRuntimePath}?${params.toString()}`;
}

export const appApi = {
  list: (params = {}) => axios.get(app, { params }),
  get: (applicationId = '') => axios.get(`${app}/${applicationId}`),
  add: (data = {}) => axios.post(app, data),
  set: (data = {}) => axios.put(app, data),
  chgPM: (data = {}) => axios.put(`${app}/chgPM/${data.applicationId}`, data),
  config: (data = {}) => axios.put(`${app}/config/${data.applicationId}`, data),
  remove: (applicationId = '') => axios.delete(`${app}/${applicationId}`),
  listServices: (params = {}) =>
    axios.get(`${app}/resources/services/${params.applicationId}`, { params }),
  listDictionaries: (params = {}) =>
    axios.get(`${app}/resources/dictionaries/${params.applicationId}`, { params }),
  listRules: (params = {}) =>
    axios.get(`${app}/resources/checkRules/${params.applicationId}`, { params }),
  listFormulas: (params = {}) =>
    axios.get(`${app}/resources/roleFormulas/${params.applicationId}`, { params }),
  addDispense: (data = {}) => axios.post(`${app}/resources`, data),
  removeDispense: (applicationId = '', resourceId = '') =>
    axios.delete(`${app}/resources/${applicationId}/${resourceId}`),
  preview: buildApplicationRuntimeUrl,
};

const module = '/apis/app/module';
export const moduleApi = {
  list: (applicationId = '') => axios.get(`${module}/list/${applicationId}`),
  get: (moduleId = '') => axios.get(`${module}/${moduleId}`),
  add: (data = {}) => axios.post(module, data),
  set: (data = {}) => axios.put(module, data),
  remove: (moduleId = '') => axios.delete(`${module}/${moduleId}`),
  getDesign: (moduleId = '') => axios.get(`${module}/tableDesign/${moduleId}`),
  setDesign: (data = {}) => axios.put(`${module}/tableDesign/${data.moduleId}`, data),
  getRequirement: (moduleId = '') => axios.get(`${module}/requirement/${moduleId}`),
  setRequirement: (data = {}) => axios.put(`${module}/requirement/${data.moduleId}`, { data }),
};

const help = '/apis/pm/help';
export const helpApi = {
  tree: (applicationId = '') => axios.get(`${help}/tree/${applicationId}`),
  get: (docId = '') => axios.get(`${help}/${docId}`),
  add: (data = {}) => axios.post(help, data),
  set: (data = {}) => axios.put(help, data),
  move: (data = {}) => axios.put(`${help}/move`, data),
  setContent: (data = {}) => axios.put(`${help}/content`, data),
  remove: (docId = '') => axios.delete(`${help}/${docId}`),
};

const version = '/apis/app/version';
export const versionApi = {
  list: (params = {}) => axios.get(`${version}/list/${params.applicationId}`, { params }),
  upload: (data = {}) =>
    axios.post(`${version}/upload/${data.applicationId}`, requestFormData(data)),
  sync: (data = {}) => axios.post(`${version}/sync/${data.applicationId}`, data),
  pull: (data = {}) => axios.post(`${version}/pull/${data.applicationId}`, data),
  published: (data = {}) => axios.post(`${version}/published/${data.applicationId}`, data),
  importPublished: (data = {}) =>
    axios.post(`${version}/import/published/${data.applicationId}/${data.versionId}`, data),
  importDraft: (data = {}) =>
    axios.post(`${version}/import/draft/${data.applicationId}/${data.versionId}`, data),
  draft: (data = {}) => axios.post(`${version}/draft/${data.applicationId}`, data),
  download: (versionId = '') => `${version}/download/${versionId}`,
  downloadPath: (versionId = '') => axios.get(`${version}/download/${versionId}`),
  remove: (versionId = '') => axios.delete(`${version}/${versionId}`),
};

const page = '/apis/page/info';
export const pageApi = {
  list: (params = {}) => axios.get(`${page}/draft/module/${params.moduleId}`, { params }),
  query: (params = {}) => axios.get(`${page}/draft/query`, { params }),
  get: (pageId = '') => axios.get(`${page}/draft/${pageId}`),
  add: (data = {}) => axios.post(`${page}/draft`, data),
  set: (data = {}) => axios.put(`${page}/draft`, data),
  publish: (pageId = '') => axios.post(`${page}/publish/${pageId}`),
  lock: (data = {}) => axios.post(`${page}/lock/${data.resourceId}`, data),
  release: (resourceId = '') => axios.post(`${page}/release/${resourceId}`),
  releaseUser: () => axios.post(`${page}/releaseUser`),
  getDraftJson: (pageId = '') => axios.get(`${page}/draftDefinition/${pageId}`),
  getJson: (pageId = '') => axios.get(`${page}/definition/${pageId}`),
  garbage: (params = {}) => axios.get(`${page}/recycle`, { params }),
  recycle: (pageId = '') => axios.post(`${page}/recycle/${pageId}`),
  recover: (pageId = '') => axios.post(`${page}/recover/${pageId}`),
  delete: (params = {}) => axios.delete(`${page}/recycle`, { params }),
  clear: () => axios.delete(`${page}/recycle`),
};

const dde = '/apis/dde/info';
export const ddeApi = {
  apiTree: (topUnit = '') => axios.get(`${dde}/apiTree/${topUnit}`),
  list: (params = {}) => axios.get(`${dde}/draft/module/${params.moduleId}`, { params }),
  query: (params = {}) => axios.get(`${dde}/draft/query`, { params }),
  get: (optApiId = '') => axios.get(`${dde}/draft/${optApiId}`),
  add: (data = {}) => axios.post(`${dde}/draft`, data),
  set: (data = {}) => axios.put(`${dde}/draft`, data),
  publish: (optApiId = '') => axios.post(`${dde}/publish/${optApiId}`),
  lock: (data = {}) => axios.post(`${dde}/lock/${data.resourceId}`, data),
  release: (resourceId = '') => axios.post(`${dde}/release/${resourceId}`),
  releaseUser: () => axios.post(`${dde}/releaseUser`),
  garbage: (params = {}) => axios.get(`${dde}/recycle`, { params }),
  recycle: (optApiId = '') => axios.post(`${dde}/recycle/${optApiId}`),
  recover: (optApiId = '') => axios.post(`${dde}/recover/${optApiId}`),
  delete: (optApiId = '') => axios.delete(`${dde}/recycle/${optApiId}`),
  clear: () => axios.delete(`${dde}/recycle`),
};

const ddeScope = '/apis/dde/optScope';
export const ddeScopeApi = {
  list: (moduleId = '') => axios.get(`${ddeScope}/module/${moduleId}`),
  add: (data = {}) => axios.post(ddeScope, data),
  set: (data = {}) => axios.put(ddeScope, data),
  remove: (optScopeCode = '') => axios.delete(`${ddeScope}/${optScopeCode}`),
};
