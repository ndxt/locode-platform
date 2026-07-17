import { http } from '@/api/core';
import { requestFormData } from '@/utils';
import { buildApplicationRuntimeUrl } from './application-runtime-url';
import type { ApiParams, FileUploadProgress, LdapSyncData, OrgUnitParams } from './types';

const auth = '/apis/sys/auth';
const user = '/apis/sys/user';
const org = '/apis/sys/org';
const tenant = '/apis/sys/tenant';
const group = '/apis/sys/group';
const personal = '/apis/sys/person';
const power = '/apis/sys/power';
const log = '/apis/sys/log';
const ldap = '/apis/sys/ldap';
const userDirectory = '/apis/sys/user-directory';
const calendar = '/apis/sys/calendar';
const mobile = '/apis/app/apk';
const library = '/apis/file/info/library';
const folder = '/apis/file/info/folder';
const file = '/apis/file';
const service = '/apis/res/service';
const table = '/apis/res/table';
const meta = '/apis/res/meta';
const metaData = '/apis/res/data';
const dict = '/apis/res/dict';
const rule = '/apis/res/check';
const formula = '/apis/res/roleFormula';
const app = '/apis/app/info';
const moduleBase = '/apis/app/module';
const help = '/apis/pm/help';
const version = '/apis/app/version';
const page = '/apis/page/info';
const dde = '/apis/dde/info';
const ddeScope = '/apis/dde/optScope';
const flowDefine = '/apis/flow/define';
const flowModule = '/apis/flow/module';
const flowManager = '/apis/flow/manager';
const flowEngine = '/apis/flow/engine';

function value(data: ApiParams, key: string): string {
  return String(data?.[key] ?? '');
}

export const authApi = {
  currentUser: () => http.get(`${auth}/currentUser`),
  loginInfo: () => http.get(`${auth}/loginInfo`),
  login: (data: ApiParams = {}) => http.post(`${auth}/login`, data),
  autoLogin: (data: ApiParams = {}) => http.post(`${auth}/autoLogin`, data),
  logout: (data: ApiParams = {}) => http.post(`${auth}/logout`, data),
  userPower: (topUnit = '') => http.get(`${auth}/userPower/${topUnit}`),
  userAppPower: (applicationId = '') => http.get(`${auth}/apis/${applicationId}`),
  sendVerifyCode: (data: ApiParams = {}) => http.post(`${auth}/sendVerifyCode`, data),
  captcha: () => http.get(`${auth}/captcha?rand=${Math.random()}`, { responseType: 'blob' }),
};

export const userApi = {
  list: (params: ApiParams = {}) => http.get(user, { params }),
  create: (data: ApiParams = {}) => http.post(`${user}/create`, data),
  get: (params: ApiParams = {}) => http.get(`${user}/get/${value(params, 'userCode')}`, { params }),
  exactQueryUser: (params: ApiParams = {}) => http.get(`${user}/exactQueryUser`, { params }),
  update: (data: ApiParams = {}) =>
    http.put(`${user}/update?topUnit=${value(data, 'topUnit')}`, data),
  changeUserPassword: (data: ApiParams = {}) =>
    http.put(`${user}/changeUserPassword?topUnit=${value(data, 'topUnit')}`, data),
  listTenant: () => http.get(`${user}/listTenant`),
  remove: (params: ApiParams = {}) =>
    http.delete(`${user}/remove/${value(params, 'topUnit')}/${value(params, 'userCode')}`),
};

export const orgApi = {
  listUnit: (params: ApiParams = {}) => http.get(`${org}/list/unit`, { params }),
  listManagedUnit: (params: ApiParams = {}) => http.get(`${org}/managedUnit`, { params }),
  listSubUnit: (params: ApiParams = {}) => http.get(`${org}/subUnit`, { params }),
  getUnit: (params: OrgUnitParams) => http.get(`${org}/unit/${params.unitCode}`, { params }),
  addUnit: (data: ApiParams = {}) => http.post(`${org}/unit`, data),
  setUnit: (data: ApiParams = {}) => http.put(`${org}/unit`, data),
  removeUnit: (unitCode = '') => http.delete(`${org}/unit/${unitCode}`),
  listUnitUser: (params: OrgUnitParams) =>
    http.get(`${org}/unitUsers/${params.topUnit}/${params.unitCode}`, { params }),
  listManagedUnitUser: (params: ApiParams = {}) => http.get(`${org}/managedUnitUser`, { params }),
  listSubUnitUser: (params: ApiParams = {}) =>
    http.get(`${org}/subUnitUser/${value(params, 'parentUnitCodes')}`, { params }),
  addUserUnit: (data: ApiParams = {}) => http.post(`${org}/userUnit`, data),
  setUserUnit: (data: ApiParams = {}) => http.put(`${org}/userUnit`, data),
  removeUserUnit: (userUnitId = '') => http.delete(`${org}/userUnit/${userUnitId}`),
  listUserUnit: (params: ApiParams = {}) =>
    http.get(`${org}/userUnits/${value(params, 'topUnit')}/${value(params, 'userCode')}`),
  inviteUser: (data: ApiParams = {}) => http.post(`${org}/inviteUser`, data),
  cancelInvite: (data: ApiParams = {}) => http.post(`${org}/cancelInvite`, data),
  applyList: (params: ApiParams = {}) => http.get(`${org}/applyList`, { params }),
  acceptApply: (data: ApiParams = {}) => http.post(`${org}/acceptApply`, data),
  rejectApply: (data: ApiParams = {}) => http.post(`${org}/rejectApply`, data),
};

export const tenantApi = {
  list: (params: ApiParams = {}) => http.get(`${tenant}/list`, { params }),
  get: (topUnit = '') => http.get(`${tenant}/${topUnit}`),
  add: (data: ApiParams = {}) => http.post(tenant, data),
  update: (data: ApiParams = {}) => http.put(tenant, data),
  remove: (data: ApiParams = {}) => http.post(`${tenant}/blankOut`, data),
  transfer: (data: ApiParams = {}) => http.post(`${tenant}/transferOwner`, data),
  config: (data: ApiParams = {}) => http.post(`${tenant}/configResources`, data),
  listAdmin: (topUnit = '') => http.get(`${tenant}/admin/${topUnit}`),
  setAdmin: (data: ApiParams = {}) => http.post(`${tenant}/admin`, data),
  removeAdmin: (topUnit = '', userCode = '') =>
    http.delete(`${tenant}/admin/${topUnit}/${userCode}`),
  listTopUnit: (params: ApiParams = {}) => http.get(`${tenant}/listTopUnit`, { params }),
};

export const groupApi = {
  list: (params: ApiParams = {}) => http.get(`${group}/${value(params, 'groupId')}`, { params }),
  add: (data: ApiParams = {}) => http.post(group, data),
  set: (data: ApiParams = {}) => http.put(group, data),
  handover: (data: ApiParams = {}) => http.post(`${group}/handover`, data),
  remove: (params: ApiParams = {}) =>
    http.delete(`${group}/${value(params, 'groupId')}/${value(params, 'userCode')}`, { params }),
};

export const personalApi = {
  checkId: (userId = '') => http.get(`${personal}/checkId/${userId}`),
  register: (data: ApiParams = {}) => http.post(`${personal}/register`, data),
  updateSelf: (data: ApiParams = {}) => http.put(`${personal}/updateSelf`, data),
  changeLoginName: (data: ApiParams = {}) => http.put(`${personal}/changeLoginName`, data),
  changePhone: (data: ApiParams = {}) => http.put(`${personal}/changePhone`, data),
  changeEmail: (data: ApiParams = {}) => http.put(`${personal}/changeEmail`, data),
  changePassword: (data: ApiParams = {}) => http.put(`${personal}/changePassword`, data),
  resetPassword: (data: ApiParams = {}) => http.put(`${personal}/resetPassword`, data),
  getAppSet: (applicationId = 'locode') => http.get(`${personal}/appSet/${applicationId}`),
  setAppSet: (data: ApiParams = {}) =>
    http.post(`${personal}/appSet/${value(data, 'applicationId') || 'locode'}`, data),
  applyList: (params: ApiParams = {}) => http.get(`${personal}/applyList`, { params }),
  cancelJoinTenant: (data: ApiParams = {}) => http.post(`${personal}/cancelJoinTenant`, data),
  applyJoinTenant: (data: ApiParams = {}) => http.post(`${personal}/applyJoinTenant`, data),
  acceptTenant: (data: ApiParams = {}) => http.post(`${personal}/acceptTenant`, data),
  rejectTenant: (data: ApiParams = {}) => http.post(`${personal}/rejectTenant`, data),
  quitTenant: (params: ApiParams = {}) => http.delete(`${personal}/exitTenant`, { params }),
  blankOut: () => http.post(`${personal}/blankOut`),
  bindInfos: () => http.get(`${personal}/bindInfos`),
  loginInfos: () => http.get(`${personal}/loginInfos`),
  cancelAutoLogin: (data: ApiParams = {}) => http.put(`${personal}/closeAutoLogin`, data),
  deleteLoginInfo: (loginSource = '') => http.delete(`${personal}/loginInfo/${loginSource}`),
};

export const powerApi = {
  listRole: async (params: ApiParams = {}, banDefault = false) => {
    const response = await http.get(`${power}/topUnitRole/${value(params, 'topUnit')}`, { params });
    const payload = response.data as { data?: Array<Record<string, unknown>> };
    if (Array.isArray(payload.data)) {
      if (banDefault) {
        payload.data = payload.data.filter((item) => item.roleType !== 'F');
      } else {
        const defaultIndex = payload.data.findIndex((item) => item.roleType === 'F');
        if (defaultIndex > -1) {
          payload.data.unshift(...payload.data.splice(defaultIndex, 1));
        }
      }
    }
    return response;
  },
  listAppRole: (params: ApiParams = {}) =>
    http.get(`${power}/appRole/${value(params, 'applicationId')}`, { params }),
  getRole: (params: ApiParams = {}) =>
    http.get(`${power}/role/${value(params, 'roleCode')}`, { params }),
  addRole: (data: ApiParams = {}) => http.post(`${power}/role`, data),
  setRole: (data: ApiParams = {}) => http.put(`${power}/role`, data),
  removeRole: (roleCode = '') => http.delete(`${power}/role/${roleCode}`),
  listRoleUser: (params: ApiParams = {}) =>
    http.get(`${power}/roleUser/${value(params, 'roleCode')}`, { params }),
  listUserRole: (params: ApiParams = {}) =>
    http.get(`${power}/userRole/${value(params, 'userCode')}`, { params }),
  addUserRole: (data: ApiParams = {}) => http.post(`${power}/userRole`, data),
  removeUserRole: (userCode = '', roleCode = '') =>
    http.delete(`${power}/userRole/${userCode}/${roleCode}`),
  listRolePower: (params: ApiParams = {}) =>
    http.get(`${power}/rolePower/${value(params, 'roleCode')}`, { params }),
  addRolePower: (data: ApiParams = {}) => http.post(`${power}/rolePower`, data),
  removeRolePower: (roleCode = '', optApiId = '') =>
    http.delete(`${power}/rolePower/${roleCode}/${optApiId}`),
  listApiPower: (params: ApiParams = {}) =>
    http.get(`${power}/rolePower/api/${value(params, 'optApiId')}`, { params }),
};

export const logApi = {
  list: (params: ApiParams = {}) => http.get(log, { params }),
  get: (logId = '') => http.get(`${log}/${logId}`),
  remove: (beginDate = '') => http.delete(`${log}/delete/${beginDate}`),
};

export const ldapApi = {
  login: (data: ApiParams = {}) => http.post(`${ldap}/login`, data),
  sync: (data: LdapSyncData) => http.post(`${ldap}/sync/${data.id}`, data),
};

export const userDirectoryApi = {
  list: (params: ApiParams = {}) =>
    http.get(`${userDirectory}/list/${value(params, 'topUnit')}`, { params }),
  listCanLogin: (directoryType = 'LDAP') =>
    http.get(`${userDirectory}/listCanLogin/${encodeURIComponent(directoryType)}`),
  add: (data: ApiParams = {}) => http.post(userDirectory, data),
  get: (params: ApiParams = {}) =>
    http.get(`${userDirectory}/${value(params, 'catalogCode')}`, { params }),
  set: (data: ApiParams = {}) => http.put(userDirectory, data),
  remove: (id = '') => http.delete(`${userDirectory}/${id}`),
};

export const calendarApi = {
  get: (params: ApiParams = {}) =>
    http.get(`${calendar}/month/${value(params, 'topUnit')}`, { params }),
  add: (data: ApiParams = {}) => http.post(`${calendar}/save`, data),
  remove: (topUnit = '', sCurDate = '') => http.delete(`${calendar}/${topUnit}/${sCurDate}`),
};

export const mobileApi = {
  list: (params: ApiParams = {}) =>
    http.get(`${mobile}/list/${value(params, 'topUnit')}`, { params }),
  add: (data: ApiParams = {}) => http.post(mobile, data),
  remove: (id = '') => http.delete(`${mobile}/${id}`),
};

export const libraryApi = {
  list: (params: ApiParams = {}) => http.get(library, { params }),
  get: (libraryId = '') => http.get(`${library}/${libraryId}`),
  add: (data: ApiParams = {}) => http.post(library, data),
  set: (data: ApiParams = {}) => http.put(library, data),
  remove: (libraryId = '') => http.delete(`${library}/${libraryId}`),
};

export const folderApi = {
  list: (folderId = '') => http.get(`${folder}/${folderId}/files`),
  get: (folderId = '') => http.get(`${folder}/${folderId}/sub`),
  add: (data: ApiParams = {}) => http.post(folder, data),
  set: (data: ApiParams = {}) => http.put(folder, data),
  remove: (folderId = '') => http.delete(`${folder}/${folderId}`),
};

export const fileApi = {
  get: (fileId = '') => http.get(`${file}/info/file/${fileId}`),
  set: (data: ApiParams = {}) => http.put(`${file}/info/file`, data),
  remove: (fileId = '') => http.delete(`${file}/info/file/${fileId}`),
  preview: (fileId = '') => (fileId ? `${file}/download/preview/${fileId}` : ''),
  downloadFile: (fileId = '') => `${file}/download/file/${fileId}`,
  downloadFileBatch: ({
    fileIds = [],
    fileName = '乐扣2批量文件',
  }: { fileIds?: string[]; fileName?: string } = {}) => {
    if (!Array.isArray(fileIds) || fileIds.length === 0) return '';
    const search = new URLSearchParams();
    fileIds.forEach((fileId) => search.append('fileIds', fileId));
    search.append('fileName', `${fileName}.zip`);
    return `${file}/download/batch?${search.toString()}`;
  },
  downloadFolder: ({
    folderId = '',
    fileName = '乐扣2文件',
  }: { folderId?: string; fileName?: string } = {}) => {
    if (!folderId) return '';
    const search = new URLSearchParams();
    search.append('fileName', `${fileName}.zip`);
    return `${file}/download/folder/${folderId}?${search.toString()}`;
  },
  whole: (
    formData: FormData,
    params: ApiParams = {},
    onProgress: FileUploadProgress = () => null,
  ) =>
    http.post(`${file}/upload/whole`, formData, {
      params,
      onUploadProgress: ({ loaded, total }) => {
        if (!total) return;
        onProgress({ percent: Math.round((loaded * 100) / total) });
      },
    }),
};

export const serviceApi = {
  list: (params: ApiParams = {}) => http.get(service, { params }),
  get: (serviceId = '') => http.get(`${service}/${serviceId}`),
  add: (data: ApiParams = {}) => http.post(service, data),
  set: (data: ApiParams = {}) => http.put(service, data),
  soap: (params: ApiParams = {}) => http.get(`${service}/soapnamespace`, { params }),
  test: (data: ApiParams = {}) => http.post(`${service}/testConnect`, data),
  create: (data: ApiParams = {}) =>
    http.post(`${service}/createH2/${value(data, 'applicationId')}`, data),
  remove: (serviceId = '') => http.delete(`${service}/${serviceId}`),
};

export const tableApi = {
  list: (params: ApiParams = {}) =>
    http.get(`${table}/list/${value(params, 'databaseId')}`, { params }),
  get: (tableId = '') => http.get(`${table}/${tableId}`),
  add: (data: ApiParams = {}) => http.post(table, data),
  set: (data: ApiParams = {}) => http.put(table, data),
  updateFromSql: (data: ApiParams = {}) => http.post(`${table}/updateFromSql`, data),
  updateViewSql: (data: ApiParams = {}) => http.post(`${table}/updateViewSql`, data),
  publish: (data: ApiParams = {}) => http.post(`${table}/publish/${value(data, 'tableId')}`, data),
  publishDatabase: (data: ApiParams = {}) =>
    http.post(`${table}/publishDatabase/${value(data, 'databaseId')}`, data),
  publishModule: (data: ApiParams = {}) =>
    http.post(`${table}/publishModule/${value(data, 'moduleId')}`, data),
  sql: (params: ApiParams = {}) => http.get(`${table}/sql/${value(params, 'tableId')}`, { params }),
  translate: (params: ApiParams = {}) => http.get(`${table}/translate`, { params }),
  remove: (tableId = '') => http.delete(`${table}/${tableId}`),
};

export const metaApi = {
  listTable: (params: ApiParams = {}) =>
    http.get(`${meta}/tables/${value(params, 'databaseId')}`, { params }),
  queryTable: (serviceId = '') => http.get(`${meta}/database/${serviceId}`),
  syncTables: (data: ApiParams = {}) => http.post(`${meta}/syncTables`, data),
  syncDatabase: (databaseId = '') => http.post(`${meta}/syncDatabase/${databaseId}`),
  getTable: (tableId = '') => http.get(`${meta}/table/${tableId}`),
  setTable: (data: ApiParams = {}) => http.put(`${meta}/table/${value(data, 'tableId')}`, data),
  listField: (params: ApiParams = {}) =>
    http.get(`${meta}/columns/${value(params, 'tableId')}`, { params }),
  setField: (data: ApiParams = {}) =>
    http.put(`${meta}/column/${value(data, 'tableId')}/${value(data, 'columnName')}`, data),
  listRel: (params: ApiParams = {}) =>
    http.get(`${meta}/relations/${value(params, 'tableId')}`, { params }),
  getRel: (params: ApiParams = {}) =>
    http.get(`${meta}/reference/${value(params, 'tableId')}/${value(params, 'columnName')}`),
  addRel: (data: ApiParams = {}) => http.post(`${meta}/relation`, data),
  setRel: (data: ApiParams = {}) => http.put(`${meta}/relation`, data),
  removeRel: (relationId = '') => http.delete(`${meta}/relation/${relationId}`),
  batchTableAttr: (data: ApiParams = {}) => http.put(`${meta}/batchUpdateTable`, data),
  batchTableColumn: (data: ApiParams = {}) => http.post(`${meta}/batchCreateColumn`, data),
  batchTableField: (data: ApiParams = {}) => http.put(`${meta}/batchUpdateColumn`, data),
  batchRemoveField: (data: ApiParams = {}) => http.put(`${meta}/batchRemoveColumn`, data),
};

export const metaDataApi = {
  list: (params: ApiParams = {}) =>
    http.get(`${metaData}/${value(params, 'tableId')}/list`, { params }),
  get: (tableId = '') => http.get(`${metaData}/${tableId}`),
  set: (data: ApiParams = {}) => http.put(`${metaData}/${value(data, 'tableId')}`, data),
  add: (data: ApiParams = {}) => http.post(`${metaData}/${value(data, 'tableId')}`, data),
  remove: (tableId = '') => http.delete(`${metaData}/${tableId}`),
};

export const dictApi = {
  list: (params: ApiParams = {}) => http.get(dict, { params }),
  get: (params: ApiParams = {}) => http.get(`${dict}/${value(params, 'catalogCode')}`, { params }),
  getDetail: (params: ApiParams = {}) =>
    http.get(`${dict}/details/${value(params, 'catalogCode')}`, { params }),
  add: (data: ApiParams = {}) => http.post(dict, data),
  set: (data: ApiParams = {}) => http.put(`${dict}/${value(data, 'catalogCode')}`, data),
  import: (data: ApiParams = {}) =>
    http.post(
      `${dict}/fromExcel/${value(data, 'catalogCode')}?topUnit=${value(data, 'topUnit')}`,
      data.formData,
    ),
  export: (params: ApiParams = {}) =>
    `${dict}/toExcel/${value(params, 'catalogCode')}?topUnit=${value(params, 'topUnit')}`,
  remove: (catalogCode = '') => http.delete(`${dict}/${catalogCode}`),
};

export const ruleApi = {
  list: (params: ApiParams = {}) => http.get(`${rule}/list`, { params }),
  listAll: (params: ApiParams = {}) => http.get(`${rule}/listAll`, { params }),
  get: (ruleId = '') => http.get(`${rule}/${ruleId}`),
  add: (data: ApiParams = {}) => http.post(rule, data),
  set: (data: ApiParams = {}) => http.put(rule, data),
  test: (data: ApiParams = {}) => http.post(`${rule}/testFormula`, data),
  remove: (ruleId = '') => http.delete(`${rule}/${ruleId}`),
};

export const formulaApi = {
  list: (params: ApiParams = {}) => http.get(formula, { params }),
  get: (formulaCode = '') => http.get(`${formula}/${formulaCode}`),
  add: (data: ApiParams = {}) => http.post(formula, data),
  set: (data: ApiParams = {}) => http.put(formula, data),
  remove: (formulaCode = '') => http.delete(`${formula}/${formulaCode}`),
  listUser: (params: ApiParams = {}) => http.get(`${formula}/calcUsers`, { params }),
  listUnit: (params: ApiParams = {}) => http.get(`${formula}/calcUnits`, { params }),
};

export const appApi = {
  list: (params: ApiParams = {}) => http.get(app, { params }),
  get: (applicationId = '') => http.get(`${app}/${applicationId}`),
  getDetail: (applicationId = '') => http.get(`${app}/detail/${applicationId}`),
  getManager: (applicationId = '') => http.get(`${app}/manager/${applicationId}`),
  add: (data: ApiParams = {}) => http.post(app, data),
  set: (data: ApiParams = {}) => http.put(app, data),
  chgPM: (data: ApiParams = {}) => http.put(`${app}/chgPM/${value(data, 'applicationId')}`, data),
  remove: (applicationId = '', confirmAppName = '') =>
    http.delete(`${app}/${applicationId}`, {
      params: { confirmApplicationId: applicationId, confirmAppName },
    }),
  listServices: (params: ApiParams = {}) =>
    http.get(`${app}/resources/services/${value(params, 'applicationId')}`, { params }),
  listDictionaries: (params: ApiParams = {}) =>
    http.get(`${app}/resources/dictionaries/${value(params, 'applicationId')}`, { params }),
  listRules: (params: ApiParams = {}) =>
    http.get(`${app}/resources/checkRules/${value(params, 'applicationId')}`, { params }),
  listFormulas: (params: ApiParams = {}) =>
    http.get(`${app}/resources/roleFormulas/${value(params, 'applicationId')}`, { params }),
  addDispense: (data: ApiParams = {}) => http.post(`${app}/resources`, data),
  removeDispense: (applicationId = '', resourceId = '') =>
    http.delete(`${app}/resources/${applicationId}/${resourceId}`),
  preview: (applicationId = '') => buildApplicationRuntimeUrl(applicationId),
};

export const moduleApi = {
  list: (applicationId = '') => http.get(`${moduleBase}/list/${applicationId}`),
  get: (moduleId = '') => http.get(`${moduleBase}/${moduleId}`),
  add: (data: ApiParams = {}) => http.post(moduleBase, data),
  set: (data: ApiParams = {}) => http.put(moduleBase, data),
  remove: (moduleId = '') => http.delete(`${moduleBase}/${moduleId}`),
  getDesign: (moduleId = '') => http.get(`${moduleBase}/tableDesign/${moduleId}`),
  setDesign: (data: ApiParams = {}) =>
    http.put(`${moduleBase}/tableDesign/${value(data, 'moduleId')}`, data),
  getRequirement: (moduleId = '') => http.get(`${moduleBase}/requirement/${moduleId}`),
  setRequirement: (data: ApiParams = {}) =>
    http.put(`${moduleBase}/requirement/${value(data, 'moduleId')}`, { data }),
};

export const helpApi = {
  tree: (applicationId = '') => http.get(`${help}/tree/${applicationId}`),
  get: (docId = '') => http.get(`${help}/${docId}`),
  add: (data: ApiParams = {}) => http.post(help, data),
  set: (data: ApiParams = {}) => http.put(help, data),
  move: (data: ApiParams = {}) => http.put(`${help}/move`, data),
  setContent: (data: ApiParams = {}) => http.put(`${help}/content`, data),
  remove: (docId = '') => http.delete(`${help}/${docId}`),
};

export const versionApi = {
  list: (params: ApiParams = {}) =>
    http.get(`${version}/list/${value(params, 'applicationId')}`, { params }),
  upload: (data: ApiParams = {}) =>
    http.post(`${version}/upload/${value(data, 'applicationId')}`, requestFormData(data)),
  sync: (data: ApiParams = {}) =>
    http.post(`${version}/sync/${value(data, 'applicationId')}`, data),
  pull: (data: ApiParams = {}) =>
    http.post(`${version}/pull/${value(data, 'applicationId')}`, data),
  published: (data: ApiParams = {}) =>
    http.post(`${version}/published/${value(data, 'applicationId')}`, data),
  importPublished: (data: ApiParams = {}) =>
    http.post(
      `${version}/import/published/${value(data, 'applicationId')}/${value(data, 'versionId')}`,
      data,
    ),
  importDraft: (data: ApiParams = {}) =>
    http.post(
      `${version}/import/draft/${value(data, 'applicationId')}/${value(data, 'versionId')}`,
      data,
    ),
  draft: (data: ApiParams = {}) =>
    http.post(`${version}/draft/${value(data, 'applicationId')}`, data),
  download: (versionId = '') => `${version}/download/${versionId}`,
  downloadPath: (versionId = '') => http.get(`${version}/download/${versionId}`),
  remove: (versionId = '') => http.delete(`${version}/${versionId}`),
};

export const pageApi = {
  list: (params: ApiParams = {}) =>
    http.get(`${page}/draft/module/${value(params, 'moduleId')}`, { params }),
  query: (params: ApiParams = {}) => http.get(`${page}/draft/query`, { params }),
  get: (pageId = '') => http.get(`${page}/draft/${pageId}`),
  add: (data: ApiParams = {}) => http.post(`${page}/draft`, data),
  set: (data: ApiParams = {}) => http.put(`${page}/draft`, data),
  publish: (pageId = '') => http.post(`${page}/publish/${pageId}`),
  lock: (data: ApiParams = {}) => http.post(`${page}/lock/${value(data, 'resourceId')}`, data),
  release: (resourceId = '') => http.post(`${page}/release/${resourceId}`),
  releaseUser: () => http.post(`${page}/releaseUser`),
  getDraftJson: (pageId = '') => http.get(`${page}/draftDefinition/${pageId}`),
  getJson: (pageId = '') => http.get(`${page}/definition/${pageId}`),
  garbage: (params: ApiParams = {}) => http.get(`${page}/recycle`, { params }),
  recycle: (pageId = '') => http.post(`${page}/recycle/${pageId}`),
  recover: (pageId = '') => http.post(`${page}/recover/${pageId}`),
  clear: (data?: ApiParams | unknown[]) => http.post(`${page}/clearRecycle`, data),
};

export const ddeApi = {
  apiTree: (topUnit = '') => http.get(`${dde}/apiTree/${topUnit}`),
  list: (params: ApiParams = {}) =>
    http.get(`${dde}/draft/module/${value(params, 'moduleId')}`, { params }),
  query: (params: ApiParams = {}) => http.get(`${dde}/draft/query`, { params }),
  get: (optApiId = '') => http.get(`${dde}/draft/${optApiId}`),
  add: (data: ApiParams = {}) => http.post(`${dde}/draft`, data),
  set: (data: ApiParams = {}) => http.put(`${dde}/draft`, data),
  publish: (optApiId = '') => http.post(`${dde}/publish/${optApiId}`),
  lock: (data: ApiParams = {}) => http.post(`${dde}/lock/${value(data, 'resourceId')}`, data),
  release: (resourceId = '') => http.post(`${dde}/release/${resourceId}`),
  releaseUser: () => http.post(`${dde}/releaseUser`),
  garbage: (params: ApiParams = {}) => http.get(`${dde}/recycle`, { params }),
  recycle: (optApiId = '') => http.post(`${dde}/recycle/${optApiId}`),
  recover: (optApiId = '') => http.post(`${dde}/recover/${optApiId}`),
  clear: (data?: ApiParams | unknown[]) => http.post(`${dde}/clearRecycle`, data),
};

export const ddeScopeApi = {
  list: (moduleId = '') => http.get(`${ddeScope}/module/${moduleId}`),
  add: (data: ApiParams = {}) => http.post(ddeScope, data),
  set: (data: ApiParams = {}) => http.put(ddeScope, data),
  remove: (optScopeCode = '') => http.delete(`${ddeScope}/${optScopeCode}`),
};

export const flowDefineApi = {
  query: (params: ApiParams = {}) => http.get(`${flowDefine}/draft/query`, { params }),
  get: (flowCode = '') => http.get(`${flowDefine}/draft/${flowCode}`),
  add: (data: ApiParams = {}) => http.post(`${flowDefine}/draft`, data),
  set: (data: ApiParams = {}) => http.put(`${flowDefine}/draft`, data),
  copy: (data: ApiParams = {}) => http.post(`${flowDefine}/copy`, data),
  publish: (flowCode = '') => http.post(`${flowDefine}/publish/${flowCode}`),
  disable: (flowCode = '') => http.put(`${flowDefine}/disable/${flowCode}`),
  enable: (flowCode = '') => http.put(`${flowDefine}/enable/${flowCode}`),
  garbage: (params: ApiParams = {}) => http.get(`${flowDefine}/recycle`, { params }),
  recycle: (flowCode = '') => http.put(`${flowDefine}/recycle/${flowCode}`),
  recover: (flowCode = '') => http.put(`${flowDefine}/recover/${flowCode}`),
  clear: (data?: ApiParams | unknown[]) => http.post(`${flowDefine}/clearRecycle`, data),
  listVersions: (params: ApiParams = {}) =>
    http.get(`${flowDefine}/versions/${value(params, 'flowCode')}`, { params }),
  getVersion: (flowCode = '', version = '') =>
    http.get(`${flowDefine}/detail/${flowCode}/${version}`),
  getRoles: (params: ApiParams = {}) => http.get(`${flowDefine}/roles`, { params }),
  getRolesByType: (params: ApiParams = {}) =>
    http.get(`${flowDefine}/roles/${params.roleType}`, { params }),
  getRoleTypes: (params: ApiParams = {}) => http.get(`${flowDefine}/roleTypes`, { params }),
  getOptTypes: () => http.get(`${flowDefine}/optTypes`),
  getNodeTypes: () => http.get(`${flowDefine}/nodeTypes`),
  getMap: (moduleId = '') => http.get(`${flowDefine}/module/${moduleId}/map`),
  getLast: (flowCode = '') => http.get(`${flowDefine}/last/${flowCode}`),
  getJson: (flowCode = '', version = '') => http.get(`${flowDefine}/json/${flowCode}/${version}`),
  getInsideUnitExp: () => http.get(`${flowDefine}/insideUnitExp`),
  getFlowNodes: (flowCode = '') => http.get(`${flowDefine}/flowNodes/${flowCode}`),
  checkFormula: (params: ApiParams = {}) => http.get(`${flowDefine}/checkFormula`, { params }),
};

export const flowModuleApi = {
  listVariables: (params: ApiParams = {}) =>
    http.get(`${flowModule}/variables/${value(params, 'moduleId')}`, { params }),
  listVariablesMap: (params: ApiParams = {}) =>
    http.get(`${flowModule}/variables/map/${value(params, 'moduleId')}`, { params }),
  listStages: (params: ApiParams = {}) =>
    http.get(`${flowModule}/stages/${value(params, 'moduleId')}`, { params }),
  listStagesMap: (params: ApiParams = {}) =>
    http.get(`${flowModule}/stages/map/${value(params, 'moduleId')}`, { params }),
  listRoles: (params: ApiParams = {}) =>
    http.get(`${flowModule}/roles/${value(params, 'moduleId')}`, { params }),
  listRolesMap: (params: ApiParams = {}) =>
    http.get(`${flowModule}/roles/map/${value(params, 'moduleId')}`, { params }),
  listOrganizes: (params: ApiParams = {}) =>
    http.get(`${flowModule}/organizes/${value(params, 'moduleId')}`, { params }),
  listOrganizesMap: (params: ApiParams = {}) =>
    http.get(`${flowModule}/organizes/map/${value(params, 'moduleId')}`, { params }),
  setVariable: (data: ApiParams = {}) => http.put(`${flowModule}/variable`, data),
  addVariable: (data: ApiParams = {}) => http.post(`${flowModule}/variable`, data),
  setStage: (data: ApiParams = {}) => http.put(`${flowModule}/stage`, data),
  addStage: (data: ApiParams = {}) => http.post(`${flowModule}/stage`, data),
  setRole: (data: ApiParams = {}) => http.put(`${flowModule}/role`, data),
  addRole: (data: ApiParams = {}) => http.post(`${flowModule}/role`, data),
  setOrganize: (data: ApiParams = {}) => http.put(`${flowModule}/organize`, data),
  addOrganize: (data: ApiParams = {}) => http.post(`${flowModule}/organize`, data),
  deleteVariable: (moduleId = '', varName = '') =>
    http.delete(`${flowModule}/variable/${moduleId}/${varName}`),
  deleteStage: (moduleId = '', stageCode = '') =>
    http.delete(`${flowModule}/stage/${moduleId}/${stageCode}`),
  deleteRole: (moduleId = '', roleCode = '') =>
    http.delete(`${flowModule}/role/${moduleId}/${roleCode}`),
  deleteOrganize: (moduleId = '', roleCode = '') =>
    http.delete(`${flowModule}/organize/${moduleId}/${roleCode}`),
};

export const flowManagerApi = {
  list: (params: ApiParams = {}) => http.get(flowManager, { params }),
  listDetails: (params: ApiParams = {}) =>
    http.get(`${flowManager}/instances/detailed`, { params }),
  listNodes: (params: ApiParams = {}) => http.get(`${flowManager}/nodeInstances`, { params }),
  get: (flowInstId = '') => http.get(`${flowManager}/instance/${flowInstId}`),
  getStages: (flowInstId = '') => http.get(`${flowManager}/instance/${flowInstId}/stages`),
  getNodes: (flowInstId = '') => http.get(`${flowManager}/instance/${flowInstId}/nodeList`),
  getActiveNodes: (flowInstId = '') =>
    http.get(`${flowManager}/instance/${flowInstId}/activeNodes`),
  getLogs: (flowInstId = '') => http.get(`${flowManager}/flowLogs/${flowInstId}`),
  listUserLogs: (params: ApiParams = {}) =>
    http.get(`${flowManager}/userLogs/${value(params, 'userCode')}`, { params }),
  getWarnLogs: (flowInstId = '') => http.get(`${flowManager}/warnings/${flowInstId}`),
  getNodeLogs: (flowInstId = '', nodeInstId = '') =>
    http.get(`${flowManager}/nodeLogs/${flowInstId}/${nodeInstId}`),
  add: (data: ApiParams = {}) => http.post(`${flowManager}/instance`, data),
  setState: (data: ApiParams = {}) => http.post(`${flowManager}/instance/state`, data),
  setSuspend: (data: ApiParams = {}) =>
    http.post(`${flowManager}/instance/${value(data, 'flowInstId')}/suspend`, data),
  setActivate: (data: ApiParams = {}) =>
    http.post(`${flowManager}/instance/${value(data, 'flowInstId')}/activate`, data),
  setStop: (data: ApiParams = {}) =>
    http.post(`${flowManager}/instance/${value(data, 'flowInstId')}/stop`, data),
  setRestart: (data: ApiParams = {}) =>
    http.post(`${flowManager}/instance/${value(data, 'flowInstId')}/restart`, data),
  setTimerSuspend: (flowInstId = '') =>
    http.post(`${flowManager}/instance/${flowInstId}/timer/suspend`),
  setTimerActivate: (flowInstId = '') =>
    http.post(`${flowManager}/instance/${flowInstId}/timer/activate`),
  setNodeSuspend: (nodeInstId = '') => http.post(`${flowManager}/node/${nodeInstId}/suspend`),
  setNodeActivate: (nodeInstId = '') => http.post(`${flowManager}/node/${nodeInstId}/activate`),
  submitNode: (nodeInstId = '') => http.post(`${flowManager}/node/${nodeInstId}/forceCommit`),
  assignNode: (data: ApiParams = {}) =>
    http.post(`${flowManager}/node/${value(data, 'nodeInstId')}/assign`, data),
  setNodeTimerSuspend: (nodeInstId = '') =>
    http.post(`${flowManager}/node/${nodeInstId}/timer/suspend`),
  setNodeTimerActivate: (nodeInstId = '') =>
    http.post(`${flowManager}/node/${nodeInstId}/timer/activate`),
  setNodeState: (nodeInstId = '', newState = '') =>
    http.put(`${flowManager}/node/${nodeInstId}/state/${newState}`),
  setUnit: (flowInstId = '', unitCode = '') =>
    http.put(`${flowManager}/instance/${flowInstId}/unit/${unitCode}`),
  setVersion: (data: ApiParams = {}) =>
    http.put(`${flowManager}/upgrade/${value(data, 'flowCode')}`, data),
  remove: (flowInstId = '') => http.delete(`${flowManager}/instance/${flowInstId}`),
  removeBatch: (data: unknown[] = []) => http.delete(`${flowManager}/instances`, { data }),
};

export const flowEngineApi = {
  getWorkTeam: (flowInstId = '') => http.get(`${flowEngine}/workTeam/${flowInstId}`),
  getWorkTeamUsersByRole: (flowInstId = '', roleCode = '') =>
    http.get(`${flowEngine}/workTeam/${flowInstId}/${roleCode}/users`),
  getOrganize: (flowInstId = '') => http.get(`${flowEngine}/organize/${flowInstId}`),
  getOrganizeUnitsByRole: (flowInstId = '', roleCode = '') =>
    http.get(`${flowEngine}/organize/${flowInstId}/${roleCode}/units`),
  getNodeVariable: (flowInstId = '', runToken = '', varName = '') =>
    http.get(`${flowEngine}/nodeVariable/${flowInstId}/${runToken}/${varName}`),
  getNodeStage: (nodeInstId = '') => http.get(`${flowEngine}/nodeStage/${nodeInstId}`),
  getNodeInstances: (flowInstId = '', nodeCode = '') =>
    http.get(`${flowEngine}/nodeInstances/${flowInstId}/${nodeCode}`),
  getNodeForCreate: (flowInstId = '') => http.get(`${flowEngine}/nodeForCreate/${flowInstId}`),
  getNodeCanBeReclaim: (nodeInstId = '') =>
    http.get(`${flowEngine}/nodeCanBeReclaim/${nodeInstId}`),
  getFlowVariables: (flowInstId = '') => http.get(`${flowEngine}/flowVariables/${flowInstId}`),
  getFlowVariablesByName: (flowInstId = '', varName = '') =>
    http.get(`${flowEngine}/flowVariables/${flowInstId}/${varName}`),
  addWorkTeam: (data: ApiParams = {}) => http.post(`${flowEngine}/workTeam`, data),
  addSingleWorkTeam: (data: ApiParams = {}) => http.post(`${flowEngine}/workTeam/single`, data),
  viewNextNode: (data: ApiParams = {}) => http.post(`${flowEngine}/viewNextNode`, data),
  viewNextNodeOperator: (data: ApiParams = {}) =>
    http.post(`${flowEngine}/viewNextNodeOperator`, data),
  updateParentNode: (data: ApiParams = {}) => http.post(`${flowEngine}/updateParentNode`, data),
  updateNodeParam: (data: ApiParams = {}) => http.post(`${flowEngine}/updateNodeParam`, data),
  submitOpt: (data: ApiParams = {}) => http.post(`${flowEngine}/submitOpt`, data),
  rollBackNode: (data: ApiParams = {}) => http.post(`${flowEngine}/rollBackNode`, data),
  reclaimNode: (data: ApiParams = {}) =>
    http.post(`${flowEngine}/reclaimNode/${value(data, 'nodeInstId')}`, data),
  prepNode: (data: ApiParams = {}) => http.post(`${flowEngine}/prepNode`, data),
  addOrganize: (data: ApiParams = {}) => http.post(`${flowEngine}/organize`, data),
  addSingleOrganize: (data: ApiParams = {}) => http.post(`${flowEngine}/organize/single`, data),
  saveNodeVariable: (data: ApiParams = {}) => http.post(`${flowEngine}/nodeVariable`, data),
  lockTask: (data: ApiParams = {}) => http.post(`${flowEngine}/lockTask`, data),
  isolatedNode: (data: ApiParams = {}) => http.post(`${flowEngine}/isolatedNode`, data),
  saveFlowVariable: (data: ApiParams = {}) => http.post(`${flowEngine}/flowVariable`, data),
  duplicateMultiNode: (data: ApiParams = {}) => http.post(`${flowEngine}/duplicateMultiNode`, data),
  disableOtherBranch: (data: ApiParams = {}) => http.post(`${flowEngine}/disableOtherBranch`, data),
  createInstance: (data: ApiParams = {}) => http.post(`${flowEngine}/createInstance`, data),
  deleteFlowVariable: (data: ApiParams = {}) => http.delete(`${flowEngine}/flowVariable`, { data }),
  deleteWorkTeamByRole: (flowInstId = '', roleCode = '') =>
    http.delete(`${flowEngine}/workTeam/${flowInstId}/${roleCode}`),
  deleteWorkTeamByUser: (flowInstId = '', roleCode = '', userCode = '') =>
    http.delete(`${flowEngine}/workTeam/${flowInstId}/${roleCode}/${userCode}`),
  deleteOrganizeByRole: (flowInstId = '', roleCode = '') =>
    http.delete(`${flowEngine}/organize/${flowInstId}/${roleCode}`),
  deleteOrganizeByUnit: (flowInstId = '', roleCode = '', unitCode = '') =>
    http.delete(`${flowEngine}/organize/${flowInstId}/${roleCode}/${unitCode}`),
};
