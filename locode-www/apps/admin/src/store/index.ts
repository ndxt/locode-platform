import { appApi, authApi, personalApi, tenantApi, userApi } from '@/api';
import { delCache, getCache, setCache } from '@/utils';
import { create } from 'zustand';
import type { ApiPayload, AppConfig, AppState, DictOption, UserInfo } from './types';

const DEFAULT_CONFIG: AppConfig = {
  catchCodes: [404, 500, 622, 627, 611, 601],
  auth: ['deptUnit', 'deptUser', 'role', 'mobile', 'lessee', 'tenant'],
  noAuth: ['/', 'login', 'retrieve', 'register'],
  uploadSize: 120,
  uploadImageSuffix: '.jpg,.jpeg,.png',
  uploadImageType: ['image/jpg', 'image/jpeg', 'image/png'],
  db: {
    name: 'locode2_db',
    version: 1,
    store: 'cache',
  },
};

const DEFAULT_DICT: Record<string, DictOption[]> = {
  TENANT_ROLE: [
    { dataCode: 'tenantOwner', dataValue: '租户拥有者' },
    { dataCode: 'tenantAdmin', dataValue: '租户管理员' },
    { dataCode: 'orgAdmin', dataValue: '组织管理员' },
    { dataCode: 'resourceAdmin', dataValue: '资源管理员' },
  ],
};

function parsePayload<T = unknown>(response: any): ApiPayload<T> {
  const payload = response?.data as ApiPayload<T> | undefined;
  return payload ?? {};
}

export const useStore = create<AppState>((set, get) => ({
  config: DEFAULT_CONFIG,
  dict: DEFAULT_DICT,
  userInfo: (getCache<UserInfo>('userInfo') ?? null) as UserInfo | null,
  appInfo: {},
  loadedAppId: '',
  accessToken: getCache<string>('accessToken') ?? '',
  themeDark: !!getCache<boolean>('dark'),
  setAccessToken: (accessToken) => set({ accessToken }),
  setUserInfo: (userInfo) => {
    set({ userInfo });
    if (userInfo) {
      setCache('userInfo', userInfo);
    }
  },
  setAppInfo: (applicationId, appInfo) => set({ loadedAppId: applicationId, appInfo }),
  setThemeDark: (themeDark) => {
    set({ themeDark });
    setCache('dark', themeDark);
  },
  setDict: (catalogCode, options) =>
    set((state) => ({
      dict: {
        ...state.dict,
        [catalogCode]: options,
      },
    })),
  reloadUser: async (mode = 'info') => {
    const [currentUserRes, loginInfoRes, appSetRes, tenantsRes] = await Promise.all([
      mode === 'info' ? authApi.currentUser() : Promise.resolve(undefined),
      mode === 'info' ? authApi.loginInfo() : Promise.resolve(undefined),
      mode === 'info' || mode === 'appSet' ? personalApi.getAppSet() : Promise.resolve(undefined),
      mode === 'info' || mode === 'tenants' ? userApi.listTenant() : Promise.resolve(undefined),
    ]);

    const userPayload = parsePayload<Record<string, unknown>>(currentUserRes);
    const loginPayload = parsePayload<Record<string, unknown>>(loginInfoRes);
    const appSetPayload = parsePayload<Record<string, unknown>>(appSetRes);
    const tenantsPayload = parsePayload<Array<Record<string, unknown>>>(tenantsRes);

    const prev = resolveUserInfo(get().userInfo ?? getCache<UserInfo>('userInfo'));
    const userInfo: UserInfo = { ...prev };

    if (userPayload.code === 0 && userPayload.data) Object.assign(userInfo, userPayload.data);
    if (loginPayload.code === 0 && loginPayload.data) Object.assign(userInfo, { loginInfo: loginPayload.data });

    const locodeSet = appSetPayload.code === 0 && appSetPayload.data ? appSetPayload.data : {};
    userInfo.appSet = { locode: locodeSet as { topUnit?: string } };

    let topUnit = (userInfo.appSet?.locode?.topUnit as string | undefined) ?? '';

    if (tenantsPayload.code === 0 && tenantsPayload.data) {
      Object.assign(userInfo, { tenants: tenantsPayload.data });
      if (!topUnit) {
        topUnit = (tenantsPayload.data[0]?.topUnit as string | undefined) ?? '';
        userInfo.appSet = { locode: { ...(userInfo.appSet?.locode ?? {}), topUnit } };
      }
    }

    if (topUnit) {
      const [tenantRes, userPowerRes] = await Promise.all([tenantApi.get(topUnit), authApi.userPower(topUnit)]);
      const tenantPayload = parsePayload<Record<string, unknown>>(tenantRes);
      const userPowerPayload = parsePayload<Record<string, any>>(userPowerRes);

      if (tenantPayload.code === 0 && tenantPayload.data) Object.assign(userInfo, { tenant: tenantPayload.data });
      if (userPowerPayload.code === 0 && userPowerPayload.data) {
        const tenantRole = userPowerPayload.data?.userGroupRoles?.[topUnit]?.roleCode ?? '';
        Object.assign(userInfo, { tenantRole });
      }
    }

    set({ userInfo });
    setCache('userInfo', userInfo);
    return userInfo;
  },
  reloadApp: async (applicationId) => {
    if (!applicationId) return {};
    const response = await appApi.get(applicationId);
    const payload = parsePayload<Record<string, unknown>>(response);
    if (payload.code === 0 && payload.data) {
      set({ appInfo: payload.data, loadedAppId: applicationId });
      return payload.data;
    }
    return {};
  },
  logout: async () => {
    try {
      await authApi.logout();
    } catch {
      // ignore
    }
    delCache('accessToken');
    delCache('userInfo');
    set({ userInfo: null, appInfo: {}, loadedAppId: '', accessToken: '' });
  },
  clearSession: () => set({ userInfo: null, appInfo: {}, loadedAppId: '', accessToken: '' }),
}));

export function resolveUserInfo(info: UserInfo | null | undefined): UserInfo {
  const value = info ?? {};
  const topUnit = value.appSet?.locode?.topUnit || value.topUnit;
  if (!topUnit) return { ...value };
  return { ...value, topUnit };
}

export function isSystemUser(info: UserInfo | null | undefined): boolean {
  return resolveUserInfo(info).topUnit === 'system';
}

export function isAdminUser(info: UserInfo | null | undefined): boolean {
  const tenantRole = resolveUserInfo(info).tenantRole;
  return tenantRole === 'tenantOwner' || tenantRole === 'tenantAdmin';
}
