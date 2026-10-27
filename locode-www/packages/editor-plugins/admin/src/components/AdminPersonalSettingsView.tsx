import { useLocaleFormErrors } from '@shenbi/i18n';
import { createDisplayError } from '@shenbi/i18n/core';
import { adminText, useAdminLocale } from '../i18n';
import {
  App,
  Avatar,
  Button,
  Card,
  DatePicker,
  Descriptions,
  Empty,
  Form,
  Image,
  Input,
  Modal,
  Popconfirm,
  Radio,
  Space,
  Spin,
  Table,
  Tag,
  Tabs,
  Tooltip,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import dayjs, { type Dayjs } from 'dayjs';
import 'dayjs/locale/zh-cn';
import customParseFormat from 'dayjs/plugin/customParseFormat';
import {
  AlertTriangle,
  Camera,
  Check,
  Pencil,
  KeyRound,
  LogOut,
  Mail,
  Phone,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Undo2,
  Plus,
  User,
  UserPlus,
  UserRoundX,
  UserRoundCog,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { validateAdminRule } from '../admin-validation';
import { invokeAdminHostAction } from '../admin-host';
import { getAdminInputEventValue } from '../admin-utils';
import type {
  AdminHostAction,
  AdminPageModule,
  AdminTenantFormValues,
  AdminTenantBlankOutFormValues,
  AdminTenantTransferFormValues,
  AdminPersonalLoginInfoRow,
  AdminPersonalProfile,
  AdminPersonalTenantRow,
  AdminViewId,
} from '../types';
import { AdminUploadBlock } from '../block/AdminUploadBlock';
import { AdminUsersBlock } from '../block/AdminUsersBlock';
import { ResizableSplitPane } from '@shenbi/editor-ui';
import '../styles/admin-view.css';

dayjs.extend(customParseFormat);
dayjs.locale('zh-cn');

const PERSONAL_TENANT_CACHE_TTL_MS = 1500;
const LOCODE_TENANT_LIST_CHANGED_EVENT = 'locode:tenant-list-changed';
const personalTenantRowsCache = new Map<
  string,
  { rows: AdminPersonalTenantRow[]; expiresAt: number }
>();
const personalTenantInflightCache = new Map<string, Promise<AdminPersonalTenantRow[]>>();

const loginTypeMap: Record<string, string> = {
  get A() {
    return adminText('automaticSignIn');
  },
  get P() {
    return adminText('password');
  },
  get T() {
    return adminText('thirdPartyAuthentication');
  },
  get E() {
    return adminText('enterpriseAuthentication');
  },
  K: 'USB_KEY',
  get B() {
    return adminText('biometricAuthentication');
  },
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function pickString(record: Record<string, unknown> | undefined, key: string): string {
  const value = record?.[key];
  return typeof value === 'string'
    ? value
    : value === undefined || value === null
      ? ''
      : String(value);
}

function pickNumber(record: Record<string, unknown> | undefined, key: string): number | undefined {
  const value = record?.[key];
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value !== '') {
    const numberValue = Number(value);
    if (Number.isFinite(numberValue)) return numberValue;
  }
  return undefined;
}

function unwrapPayload(value: unknown): unknown {
  if (isRecord(value) && Object.prototype.hasOwnProperty.call(value, 'code')) {
    return value.data;
  }
  return value;
}

function extractRows(value: unknown): Record<string, unknown>[] {
  const payload = unwrapPayload(value);
  if (Array.isArray(payload)) return payload.filter(isRecord);
  if (!isRecord(payload)) return [];
  for (const key of ['rows', 'objList', 'list', 'records', 'data']) {
    const rows = payload[key];
    if (Array.isArray(rows)) return rows.filter(isRecord);
  }
  return [];
}

function normalizeProfile(value: unknown): AdminPersonalProfile {
  const payload = unwrapPayload(value);
  return isRecord(payload) ? { ...payload } : {};
}

function normalizeTenantRow(row: Record<string, unknown>): AdminPersonalTenantRow {
  return {
    ...row,
    topUnit: pickString(row, 'topUnit'),
    tenantName: pickString(row, 'tenantName'),
    tenantDesc: pickString(row, 'tenantDesc'),
    remarks: pickString(row, 'remarks'),
    logoFileId: pickString(row, 'logoFileId'),
    ownUser: pickString(row, 'ownUser'),
    ownerName: pickString(row, 'ownerName') || pickString(row, 'ownUserName'),
    appNumberLimit: pickNumber(row, 'appNumberLimit'),
    appCount: pickNumber(row, 'appCount'),
    serviceNumberLimit: pickNumber(row, 'serviceNumberLimit'),
    serviceCount: pickNumber(row, 'serviceCount'),
    userNumberLimit: pickNumber(row, 'userNumberLimit'),
    userCount: pickNumber(row, 'userCount'),
    unitNumberLimit: pickNumber(row, 'unitNumberLimit'),
    unitCount: pickNumber(row, 'unitCount'),
    fileSpaceLimit: pickNumber(row, 'fileSpaceLimit'),
    applyState: pickString(row, 'applyState'),
    applyRemark: pickString(row, 'applyRemark'),
    approveRemark: pickString(row, 'approveRemark'),
    applied: Boolean(row.applied),
    raw: row,
  };
}

function normalizeTenants(value: unknown): AdminPersonalTenantRow[] {
  return extractRows(value).map(normalizeTenantRow);
}

function normalizeTenantDetail(
  value: unknown,
  fallback: AdminPersonalTenantRow,
): AdminPersonalTenantRow {
  const payload = unwrapPayload(value);
  if (!isRecord(payload)) return fallback;
  const fallbackRaw = isRecord(fallback.raw) ? fallback.raw : {};
  return normalizeTenantRow({ ...fallbackRaw, ...fallback, ...payload });
}

function normalizeLoginInfos(value: unknown): AdminPersonalLoginInfoRow[] {
  return extractRows(value).map((row) => ({
    ...row,
    loginTime: pickString(row, 'loginTime'),
    loginSource: pickString(row, 'loginSource'),
    loginType: pickString(row, 'loginType'),
    loginIp: pickString(row, 'loginIp'),
    autoLogin: Boolean(row.autoLogin),
    accessToken: pickString(row, 'accessToken'),
    userCode: pickString(row, 'userCode'),
    raw: row,
  }));
}

function cloneTenantRows(rows: AdminPersonalTenantRow[]): AdminPersonalTenantRow[] {
  return rows.map((row) => ({
    ...row,
    raw: isRecord(row.raw) ? { ...row.raw } : row.raw,
  }));
}

function userStatusLabel(status?: string): { text: string; color: string } {
  if (status === 'T') return { text: adminText('normal'), color: 'green' };
  if (status === 'F') return { text: adminText('disableStatus'), color: 'red' };
  return { text: adminText('expired'), color: 'red' };
}

function sexLabel(value?: string): string {
  if (value === 'M') return adminText('male');
  if (value === 'W') return adminText('female');
  return '-';
}

function getAvatarPreviewUrl(profile: AdminPersonalProfile): string | undefined {
  return profile.avatarPreviewUrl?.trim() ? profile.avatarPreviewUrl : undefined;
}

function normalizeBirthdayValue(value?: string): Dayjs | null {
  if (!value?.trim()) {
    return null;
  }
  const parsed = dayjs(value, ['YYYY-MM-DD HH:mm:ss', 'YYYY-MM-DD'], true);
  return parsed.isValid() ? parsed : null;
}

function formatBirthdayLabel(value?: string): string {
  const parsed = normalizeBirthdayValue(value);
  return parsed ? parsed.format('YYYY-MM-DD') : '-';
}

function buildVerifyPayload(
  verifyType: string,
  sendValue: string,
  userCode: string,
  captchaCode: string,
): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    userCode,
    captchaCode,
    verifyType,
    verifyChannel: sendValue,
  };

  if (!['P', 'E'].includes(sendValue)) {
    if (sendValue.includes('@')) {
      payload.verifyChannel = 'E';
      payload.emailNo = sendValue;
    } else {
      payload.verifyChannel = 'P';
      payload.phoneNumber = sendValue;
    }
  }

  return payload;
}

export function AdminPersonalSettingsView({
  pageModule,
  pluginContext,
}: {
  viewId: AdminViewId;
  pageModule: AdminPageModule;
  pluginContext: any;
}) {
  const locale = useAdminLocale();
  const { message: messageApi } = App.useApp();
  const [profile, setProfile] = useState<AdminPersonalProfile>({});
  const [tenantMode, setTenantMode] = useState<'O' | 'U' | 'T'>('O');
  const [tenantLoading, setTenantLoading] = useState(false);
  const [tenantRows, setTenantRows] = useState<AdminPersonalTenantRow[]>([]);
  const [loginLoading, setLoginLoading] = useState(false);
  const [loginRows, setLoginRows] = useState<AdminPersonalLoginInfoRow[]>([]);
  const [avatarUploading, setAvatarUploading] = useState(false);
  const [editProfileOpen, setEditProfileOpen] = useState(false);
  const [phoneOpen, setPhoneOpen] = useState(false);
  const [emailOpen, setEmailOpen] = useState(false);
  const [loginNameOpen, setLoginNameOpen] = useState(false);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [blankOutAccountOpen, setBlankOutAccountOpen] = useState(false);
  const [blankOutAccountSaving, setBlankOutAccountSaving] = useState(false);
  const [joinTenantOpen, setJoinTenantOpen] = useState(false);
  const [tenantEditorMode, setTenantEditorMode] = useState<'create' | 'edit' | null>(null);
  const [tenantEditorSaving, setTenantEditorSaving] = useState(false);
  const [tenantEditorTenant, setTenantEditorTenant] = useState<AdminPersonalTenantRow | null>(null);
  const [createTenantEntryLoading, setCreateTenantEntryLoading] = useState(false);
  const [transferTenant, setTransferTenant] = useState<AdminPersonalTenantRow | null>(null);
  const [transferTenantSaving, setTransferTenantSaving] = useState(false);
  const [blankOutTenant, setBlankOutTenant] = useState<AdminPersonalTenantRow | null>(null);
  const [blankOutTenantSaving, setBlankOutTenantSaving] = useState(false);
  const [joinTenantQuery, setJoinTenantQuery] = useState('');
  const [joinTenantRows, setJoinTenantRows] = useState<AdminPersonalTenantRow[]>([]);
  const [joinTenantLoading, setJoinTenantLoading] = useState(false);
  const [reapplyTenant, setReapplyTenant] = useState<AdminPersonalTenantRow | null>(null);
  const [reapplySaving, setReapplySaving] = useState(false);
  const [verifyCountdown, setVerifyCountdown] = useState(0);
  const [verifyModalOpen, setVerifyModalOpen] = useState(false);
  const [verifyModalLoading, setVerifyModalLoading] = useState(false);
  const [verifyCaptchaLoading, setVerifyCaptchaLoading] = useState(false);
  const [verifyCaptchaUrl, setVerifyCaptchaUrl] = useState('');
  const [passwordCaptchaLoading, setPasswordCaptchaLoading] = useState(false);
  const [passwordCaptchaUrl, setPasswordCaptchaUrl] = useState('');
  const [verifyRequest, setVerifyRequest] = useState<{
    verifyType: string;
    sendValue: string;
  } | null>(null);
  const [profileForm] = Form.useForm();
  useLocaleFormErrors(profileForm);
  const [phoneForm] = Form.useForm();
  useLocaleFormErrors(phoneForm);
  const [emailForm] = Form.useForm();
  useLocaleFormErrors(emailForm);
  const [loginNameForm] = Form.useForm();
  useLocaleFormErrors(loginNameForm);
  const [passwordForm] = Form.useForm();
  useLocaleFormErrors(passwordForm);
  const [blankOutAccountForm] = Form.useForm<{
    verifyChannel?: string;
    verifyCode?: string;
  }>();
  useLocaleFormErrors(blankOutAccountForm);
  const [verifyForm] = Form.useForm();
  useLocaleFormErrors(verifyForm);
  const [tenantForm] = Form.useForm<AdminTenantFormValues>();
  useLocaleFormErrors(tenantForm);
  const [transferTenantForm] = Form.useForm<AdminTenantTransferFormValues>();
  useLocaleFormErrors(transferTenantForm);
  const [blankOutTenantForm] = Form.useForm<AdminTenantBlankOutFormValues>();
  useLocaleFormErrors(blankOutTenantForm);
  const [reapplyForm] = Form.useForm();
  useLocaleFormErrors(reapplyForm);
  const initializedRef = useRef(false);
  const tenantEffectReadyRef = useRef(false);
  const pageModuleRef = useRef(pageModule);
  const pluginContextRef = useRef(pluginContext);
  const messageApiRef = useRef(messageApi);
  pageModuleRef.current = pageModule;
  pluginContextRef.current = pluginContext;
  messageApiRef.current = messageApi;

  const invoke = useCallback(async (action: AdminHostAction, params?: Record<string, unknown>) => {
    return await invokeAdminHostAction(
      pluginContextRef.current,
      pageModuleRef.current,
      action,
      params,
    );
  }, []);

  const notifySuccess = useCallback((text: string) => void messageApiRef.current.success(text), []);
  const notifyWarning = useCallback((text: string) => void messageApiRef.current.warning(text), []);
  const notifyError = useCallback((text: string) => void messageApiRef.current.error(text), []);
  const notifyTenantListChanged = useCallback(() => {
    personalTenantRowsCache.clear();
    personalTenantInflightCache.clear();
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(LOCODE_TENANT_LIST_CHANGED_EVENT));
    }
  }, []);

  const refreshProfile = useCallback(async () => {
    const result = await invoke('getProfile');
    if (!result.ok) {
      notifyWarning(result.reason ?? adminText('failedToLoadYourProfile'));
      return;
    }
    const payload = isRecord(result.data) ? result.data : {};
    const nextProfile = normalizeProfile(payload.userInfo ?? payload.profile ?? result.data);
    const avatarPreviewUrl =
      typeof payload.avatarPreviewUrl === 'string' ? payload.avatarPreviewUrl : '';
    setProfile({ ...nextProfile, avatarPreviewUrl });
  }, [invoke, notifyWarning]);

  const refreshLoginInfos = useCallback(async () => {
    setLoginLoading(true);
    try {
      const result = await invoke('loginInfos');
      if (!result.ok) {
        notifyWarning(result.reason ?? adminText('failedToLoadSignInInformation'));
        return;
      }
      setLoginRows(normalizeLoginInfos(result.data));
    } catch (error) {
      notifyError(
        error instanceof Error ? error.message : adminText('failedToLoadSignInInformation'),
      );
    } finally {
      setLoginLoading(false);
    }
  }, [invoke, notifyError, notifyWarning]);

  const refreshTenants = useCallback(
    async (mode: 'O' | 'U' | 'T' = tenantMode) => {
      setTenantLoading(true);
      try {
        const cacheKey = mode;
        const now = Date.now();
        const cached = personalTenantRowsCache.get(cacheKey);
        if (cached && cached.expiresAt > now) {
          setTenantRows(cloneTenantRows(cached.rows));
          return;
        }

        let inflight = personalTenantInflightCache.get(cacheKey);
        if (!inflight) {
          inflight = invoke('listTenants', { query: { mode } }).then((result) => {
            if (!result.ok) {
              throw createDisplayError(
                () => result.reason ?? adminText('failedToLoadTenantInformation'),
              );
            }
            const rows = normalizeTenants(result.data);
            personalTenantRowsCache.set(cacheKey, {
              rows: cloneTenantRows(rows),
              expiresAt: Date.now() + PERSONAL_TENANT_CACHE_TTL_MS,
            });
            return rows;
          });
          personalTenantInflightCache.set(cacheKey, inflight);
        }

        const rows = await inflight;
        setTenantRows(cloneTenantRows(rows));
      } catch (error) {
        setTenantRows([]);
        notifyError(
          error instanceof Error ? error.message : adminText('failedToLoadTenantInformation'),
        );
      } finally {
        personalTenantInflightCache.delete(mode);
        setTenantLoading(false);
      }
    },
    [invoke, notifyError, notifyWarning, tenantMode],
  );

  useEffect(() => {
    if (initializedRef.current) {
      return;
    }
    initializedRef.current = true;
    tenantEffectReadyRef.current = false;
    void refreshProfile();
    void refreshLoginInfos();
    void refreshTenants(tenantMode);
  }, [refreshLoginInfos, refreshProfile, refreshTenants, tenantMode]);

  useEffect(() => {
    if (!initializedRef.current) {
      return;
    }
    if (!tenantEffectReadyRef.current) {
      tenantEffectReadyRef.current = true;
      return;
    }
    void refreshTenants(tenantMode);
  }, [refreshTenants, tenantMode]);

  useEffect(() => {
    if (verifyCountdown <= 0) return undefined;
    const timer = window.setInterval(() => {
      setVerifyCountdown((current) => (current > 0 ? current - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [verifyCountdown]);

  useEffect(() => {
    return () => {
      if (verifyCaptchaUrl.startsWith('blob:')) {
        URL.revokeObjectURL(verifyCaptchaUrl);
      }
    };
  }, [verifyCaptchaUrl]);

  useEffect(() => {
    return () => {
      if (passwordCaptchaUrl.startsWith('blob:')) {
        URL.revokeObjectURL(passwordCaptchaUrl);
      }
    };
  }, [passwordCaptchaUrl]);

  const avatarUrl = getAvatarPreviewUrl(profile);
  const statusTag = useMemo(
    () => userStatusLabel(profile.userStatus),
    [locale, profile.userStatus],
  );
  const tenantEditorIsCreate = tenantEditorMode === 'create';
  const tenantEditorTitle = tenantEditorIsCreate
    ? adminText('createTenant')
    : adminText('editTenantTitle', {
        suffix: tenantEditorTenant?.tenantName ? `：${tenantEditorTenant.tenantName}` : '',
      });

  const uploadAvatar = useCallback(
    async (file: File) => {
      setAvatarUploading(true);
      try {
        const result = await invoke('uploadAvatar', { file, fileName: file.name });
        if (!result.ok) {
          throw createDisplayError(() => result.reason ?? adminText('uploadFailed'));
        }
        const payload = isRecord(result.data) ? result.data : {};
        const fileId = pickString(payload, 'fileId');
        const updateResult = await invoke('updateSelf', {
          userCode: profile.userCode,
          userName: profile.userName,
          userSex: profile.userSex,
          userBirthday: profile.userBirthday,
          userDesc: profile.userDesc,
          avatarImage: fileId,
        });
        if (!updateResult.ok) {
          throw createDisplayError(
            () => updateResult.reason ?? adminText('failedToUpdateTheAvatar'),
          );
        }
        notifySuccess(adminText('avatarUpdated'));
        await refreshProfile();
      } catch (error) {
        notifyError(error instanceof Error ? error.message : adminText('failedToUpdateTheAvatar'));
        throw error;
      } finally {
        setAvatarUploading(false);
      }
    },
    [invoke, notifyError, notifySuccess, profile, refreshProfile],
  );

  const refreshVerifyCaptcha = useCallback(async () => {
    setVerifyCaptchaLoading(true);
    try {
      const result = await invoke('loadVerifyCaptcha');
      if (!result.ok) {
        throw createDisplayError(() => result.reason ?? adminText('failedToLoadTheCaptcha'));
      }
      const payload = isRecord(result.data) ? result.data : {};
      const nextUrl = pickString(payload, 'captchaUrl');
      setVerifyCaptchaUrl((current) => {
        if (current.startsWith('blob:')) {
          URL.revokeObjectURL(current);
        }
        return nextUrl;
      });
    } catch (error) {
      notifyError(error instanceof Error ? error.message : adminText('failedToLoadTheCaptcha'));
    } finally {
      setVerifyCaptchaLoading(false);
    }
  }, [invoke, notifyError]);

  const refreshPasswordCaptcha = useCallback(async () => {
    setPasswordCaptchaLoading(true);
    try {
      const result = await invoke('loadVerifyCaptcha');
      if (!result.ok) {
        throw createDisplayError(
          () => result.reason ?? adminText('failedToLoadTheVerificationCode'),
        );
      }
      const payload = isRecord(result.data) ? result.data : {};
      const nextUrl = pickString(payload, 'captchaUrl');
      setPasswordCaptchaUrl((current) => {
        if (current.startsWith('blob:')) {
          URL.revokeObjectURL(current);
        }
        return nextUrl;
      });
    } catch (error) {
      notifyError(
        error instanceof Error ? error.message : adminText('failedToLoadTheVerificationCode'),
      );
    } finally {
      setPasswordCaptchaLoading(false);
    }
  }, [invoke, notifyError]);

  const openVerifyModal = useCallback(
    async (verifyType: string, sendValue: string) => {
      if (!sendValue.trim()) {
        notifyWarning(adminText('enterARecipientAddressFirst'));
        return;
      }
      setVerifyRequest({ verifyType, sendValue });
      setVerifyModalOpen(true);
      verifyForm.resetFields();
      await refreshVerifyCaptcha();
    },
    [notifyWarning, refreshVerifyCaptcha, verifyForm],
  );

  const sendVerify = useCallback(async () => {
    if (!verifyRequest) {
      return;
    }
    const values = await verifyForm.validateFields();
    setVerifyModalLoading(true);
    try {
      const result = await invoke(
        'sendVerifyCode',
        buildVerifyPayload(
          verifyRequest.verifyType,
          verifyRequest.sendValue,
          String(profile.userCode ?? ''),
          String(values.captchaCode ?? ''),
        ),
      );
      if (!result.ok) {
        throw createDisplayError(
          () => result.reason ?? adminText('failedToSendTheVerificationCode'),
        );
      }
      notifySuccess(adminText('verificationCodeSent'));
      setVerifyCountdown(60);
      setVerifyModalOpen(false);
      verifyForm.resetFields();
    } catch (error) {
      notifyError(
        error instanceof Error ? error.message : adminText('failedToSendTheVerificationCode'),
      );
      verifyForm.resetFields();
      await refreshVerifyCaptcha();
    } finally {
      setVerifyModalLoading(false);
    }
  }, [
    invoke,
    notifyError,
    notifySuccess,
    profile.userCode,
    refreshVerifyCaptcha,
    verifyForm,
    verifyRequest,
  ]);

  const submitProfile = useCallback(async () => {
    const values = await profileForm.validateFields();
    const result = await invoke('updateSelf', {
      userCode: profile.userCode,
      userName: values.userName,
      userSex: values.userSex,
      userBirthday: dayjs.isDayjs(values.userBirthday)
        ? values.userBirthday.format('YYYY-MM-DD')
        : '',
      userDesc: values.userDesc,
      avatarImage: profile.avatarImage,
    });
    if (!result.ok) {
      notifyError(result.reason ?? adminText('saveFailed'));
      return;
    }
    notifySuccess(adminText('saved'));
    setEditProfileOpen(false);
    await refreshProfile();
  }, [
    invoke,
    notifyError,
    notifySuccess,
    profile.avatarImage,
    profile.userCode,
    profileForm,
    refreshProfile,
  ]);

  const submitPhone = useCallback(async () => {
    const values = await phoneForm.validateFields();
    const result = await invoke('changePhone', {
      userCode: profile.userCode,
      phoneNumber: values.phoneNumber,
      verifyCode: values.verifyCode,
      verifyChannel: 'P',
    });
    if (!result.ok) {
      notifyError(result.reason ?? adminText('updateFailed'));
      return;
    }
    notifySuccess(adminText('updated2'));
    setPhoneOpen(false);
    await refreshProfile();
  }, [invoke, notifyError, notifySuccess, phoneForm, profile.userCode, refreshProfile]);

  const submitEmail = useCallback(async () => {
    const values = await emailForm.validateFields();
    const result = await invoke('changeEmail', {
      userCode: profile.userCode,
      emailId: values.emailId,
      verifyCode: values.verifyCode,
      verifyChannel: 'E',
    });
    if (!result.ok) {
      notifyError(result.reason ?? adminText('updateFailed'));
      return;
    }
    notifySuccess(adminText('updated2'));
    setEmailOpen(false);
    await refreshProfile();
  }, [emailForm, invoke, notifyError, notifySuccess, profile.userCode, refreshProfile]);

  const submitLoginName = useCallback(async () => {
    const values = await loginNameForm.validateFields();
    const result = await invoke('changeLoginName', {
      userCode: profile.userCode,
      loginName: values.loginName,
      verifyChannel: values.verifyChannel,
      verifyCode: values.verifyCode,
    });
    if (!result.ok) {
      notifyError(result.reason ?? adminText('updateFailed'));
      return;
    }
    notifySuccess(adminText('updated2'));
    setLoginNameOpen(false);
    await refreshProfile();
  }, [invoke, loginNameForm, notifyError, notifySuccess, profile.userCode, refreshProfile]);

  const submitPassword = useCallback(async () => {
    let values;
    try {
      values = await passwordForm.validateFields();
    } catch {
      return;
    }
    const result = await invoke('changePassword', {
      userCode: profile.userCode,
      password: values.password,
      newPassword: values.newPassword,
      checkCode: values.checkCode,
    });
    if (!result.ok) {
      notifyError(result.reason ?? adminText('updateFailed'));
      passwordForm.setFieldValue('checkCode', '');
      void refreshPasswordCaptcha();
      return;
    }
    notifySuccess(adminText('passwordChanged'));
    passwordForm.resetFields();
    setPasswordOpen(false);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('locode-auth-required'));
    }
  }, [invoke, notifyError, notifySuccess, passwordForm, profile.userCode, refreshPasswordCaptcha]);

  const openBlankOutAccount = useCallback(() => {
    blankOutAccountForm.resetFields();
    const defaultVerifyChannel = profile.phoneNumber ? 'P' : profile.emailId ? 'E' : undefined;
    if (defaultVerifyChannel) {
      blankOutAccountForm.setFieldsValue({ verifyChannel: defaultVerifyChannel });
    }
    setBlankOutAccountOpen(true);
  }, [blankOutAccountForm, profile.emailId, profile.phoneNumber]);

  const submitBlankOutAccount = useCallback(async () => {
    const values = await blankOutAccountForm.validateFields();
    setBlankOutAccountSaving(true);
    try {
      const result = await invoke('blankOutAccount', {
        userCode: profile.userCode,
        verifyChannel: values.verifyChannel,
        verifyCode: values.verifyCode,
      });
      if (!result.ok) {
        notifyError(result.reason ?? adminText('closureFailed'));
        return;
      }
      notifySuccess(result.reason ?? adminText('accountClosed'));
      setBlankOutAccountOpen(false);
      blankOutAccountForm.resetFields();
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('locode-auth-required'));
      }
    } catch (error) {
      notifyError(error instanceof Error ? error.message : adminText('closureFailed'));
    } finally {
      setBlankOutAccountSaving(false);
    }
  }, [blankOutAccountForm, invoke, notifyError, notifySuccess, profile.userCode]);

  const openCreateTenant = useCallback(() => {
    tenantForm.resetFields();
    tenantForm.setFieldsValue({
      tenantName: '',
      ownUser: profile.userCode ?? '',
      tenantDesc: '',
    });
    setTenantEditorTenant(null);
    setTenantEditorMode('create');
  }, [profile.userCode, tenantForm]);

  const handleCreateTenantEntryClick = useCallback(async () => {
    if (createTenantEntryLoading) return;
    setCreateTenantEntryLoading(true);
    try {
      const result = await invoke('canCreateTenant');
      if (!result.ok) {
        notifyError(result.reason ?? adminText('failedToCheckTenantCreationPermissions'));
        return;
      }
      if (!result.data) {
        notifyWarning(adminText('youCannotCreateATenant'));
        return;
      }
      openCreateTenant();
    } catch (error) {
      notifyError(
        error instanceof Error
          ? error.message
          : adminText('failedToCheckTenantCreationPermissions'),
      );
    } finally {
      setCreateTenantEntryLoading(false);
    }
  }, [createTenantEntryLoading, invoke, notifyError, notifyWarning, openCreateTenant]);

  const loadTenantDetail = useCallback(
    async (tenant: AdminPersonalTenantRow): Promise<AdminPersonalTenantRow | null> => {
      if (!tenant.topUnit) return tenant;
      try {
        const result = await invoke('detail', { record: { topUnit: tenant.topUnit } });
        if (!result.ok) {
          notifyError(result.reason ?? adminText('failedToLoadTenantDetails'));
          return null;
        }
        return normalizeTenantDetail(result.data, tenant);
      } catch (error) {
        notifyError(
          error instanceof Error ? error.message : adminText('failedToLoadTenantDetails'),
        );
        return null;
      }
    },
    [invoke, notifyError],
  );

  const buildTenantFormValues = useCallback(
    (tenant: AdminPersonalTenantRow): AdminTenantFormValues => ({
      tenantName: tenant.tenantName ?? '',
      ownUser: tenant.ownUser ?? profile.userCode ?? '',
      tenantDesc: tenant.tenantDesc || tenant.remarks || '',
    }),
    [profile.userCode],
  );

  const openEditTenant = useCallback(
    async (tenant: AdminPersonalTenantRow) => {
      const detail = await loadTenantDetail(tenant);
      if (!detail) return;
      tenantForm.resetFields();
      tenantForm.setFieldsValue(buildTenantFormValues(detail));
      setTenantEditorTenant(detail);
      setTenantEditorMode('edit');
    },
    [buildTenantFormValues, loadTenantDetail, tenantForm],
  );

  const closeTenantEditor = useCallback(() => {
    setTenantEditorMode(null);
    setTenantEditorTenant(null);
    tenantForm.resetFields();
  }, [tenantForm]);

  const submitTenantEditor = useCallback(async () => {
    const mode = tenantEditorMode;
    const targetTenant = tenantEditorTenant;
    if (!mode || tenantEditorSaving) return;
    if (mode === 'edit' && !targetTenant?.topUnit) return;

    const values = await tenantForm.validateFields();
    const ownerUser = String(
      mode === 'create'
        ? (profile.userCode ?? values.ownUser ?? '')
        : (targetTenant?.ownUser ?? profile.userCode ?? ''),
    ).trim();
    if (!ownerUser) {
      notifyError(adminText('theCurrentUserCodeIsEmptyTheTenantCannotBeSaved'));
      return;
    }

    const record = {
      ...(mode === 'edit'
        ? { topUnit: targetTenant?.topUnit, logoFileId: targetTenant?.logoFileId }
        : {}),
      ownUser: ownerUser,
      tenantName: String(values.tenantName ?? '').trim(),
      tenantDesc: String(values.tenantDesc ?? '').trim(),
    };
    setTenantEditorSaving(true);
    try {
      const result =
        mode === 'create' ? await invoke('create', { record }) : await invoke('update', { record });
      if (!result.ok) {
        notifyError(
          result.reason ??
            (mode === 'create'
              ? adminText('failedToCreateTheTenant')
              : adminText('failedToUpdateTheTenant')),
        );
        return;
      }
      notifySuccess(
        result.reason ?? (mode === 'create' ? adminText('tenantCreated') : adminText('updated')),
      );
      closeTenantEditor();
      setTenantMode('O');
      notifyTenantListChanged();
      await refreshTenants('O');
      if (mode === 'create') {
        await refreshProfile();
      }
    } catch (error) {
      notifyError(
        error instanceof Error
          ? error.message
          : mode === 'create'
            ? adminText('failedToCreateTheTenant')
            : adminText('failedToUpdateTheTenant'),
      );
    } finally {
      setTenantEditorSaving(false);
    }
  }, [
    closeTenantEditor,
    invoke,
    notifyError,
    notifySuccess,
    notifyTenantListChanged,
    profile.userCode,
    refreshProfile,
    refreshTenants,
    tenantEditorMode,
    tenantEditorSaving,
    tenantEditorTenant,
    tenantForm,
  ]);

  const openTransferTenant = useCallback(
    async (tenant: AdminPersonalTenantRow) => {
      const detail = await loadTenantDetail(tenant);
      if (!detail) return;
      transferTenantForm.resetFields();
      transferTenantForm.setFieldsValue({
        tenantName: detail.tenantName ?? '',
        userName: detail.ownUser ?? profile.userCode ?? '',
      });
      setTransferTenant(detail);
    },
    [loadTenantDetail, profile.userCode, transferTenantForm],
  );

  const closeTransferTenant = useCallback(() => {
    setTransferTenant(null);
    transferTenantForm.resetFields();
  }, [transferTenantForm]);

  const submitTransferTenant = useCallback(async () => {
    if (!transferTenant?.topUnit || transferTenantSaving) return;
    const values = await transferTenantForm.validateFields();
    const { userName: _userName, ...record } = values;
    setTransferTenantSaving(true);
    try {
      const result = await invoke('transferTenantOwner', {
        record: { ...record, topUnit: transferTenant.topUnit },
      });
      if (!result.ok) {
        notifyError(result.reason ?? adminText('ownershipTransferFailed'));
        return;
      }
      notifySuccess(result.reason ?? adminText('ownershipTransferred'));
      closeTransferTenant();
      personalTenantRowsCache.clear();
      personalTenantInflightCache.clear();
      await refreshTenants('O');
      await refreshProfile();
      notifyTenantListChanged();
    } catch (error) {
      notifyError(error instanceof Error ? error.message : adminText('ownershipTransferFailed'));
    } finally {
      setTransferTenantSaving(false);
    }
  }, [
    closeTransferTenant,
    invoke,
    notifyError,
    notifySuccess,
    notifyTenantListChanged,
    refreshProfile,
    refreshTenants,
    transferTenant,
    transferTenantForm,
    transferTenantSaving,
  ]);

  const openBlankOutTenant = useCallback(
    async (tenant: AdminPersonalTenantRow) => {
      const detail = await loadTenantDetail(tenant);
      if (!detail) return;
      blankOutTenantForm.resetFields();
      setBlankOutTenant(detail);
    },
    [blankOutTenantForm, loadTenantDetail],
  );

  const closeBlankOutTenant = useCallback(() => {
    setBlankOutTenant(null);
    blankOutTenantForm.resetFields();
  }, [blankOutTenantForm]);

  const submitBlankOutTenant = useCallback(async () => {
    if (!blankOutTenant?.topUnit || blankOutTenantSaving) return;
    const values = await blankOutTenantForm.validateFields();
    setBlankOutTenantSaving(true);
    try {
      const result = await invoke('blankOutTenant', {
        record: {
          topUnit: blankOutTenant.topUnit,
          tenantNameConf: blankOutTenant.tenantName,
          ...values,
        },
      });
      if (!result.ok) {
        notifyError(result.reason ?? adminText('closureFailed'));
        return;
      }
      notifySuccess(result.reason ?? adminText('closed'));
      closeBlankOutTenant();
      personalTenantRowsCache.clear();
      personalTenantInflightCache.clear();
      await refreshTenants('O');
      await refreshProfile();
      notifyTenantListChanged();
    } catch (error) {
      notifyError(error instanceof Error ? error.message : adminText('closureFailed'));
    } finally {
      setBlankOutTenantSaving(false);
    }
  }, [
    blankOutTenant,
    blankOutTenantForm,
    blankOutTenantSaving,
    closeBlankOutTenant,
    invoke,
    notifyError,
    notifySuccess,
    notifyTenantListChanged,
    refreshProfile,
    refreshTenants,
  ]);

  const openJoinTenant = useCallback(async () => {
    setJoinTenantOpen(true);
    setJoinTenantLoading(true);
    try {
      const [availableResult, joinedResult] = await Promise.all([
        invoke('listAvailableTenants', { tenantName: joinTenantQuery }),
        invoke('listTenants', { query: { mode: 'O' } }),
      ]);
      if (!availableResult.ok) {
        notifyWarning(availableResult.reason ?? adminText('failedToLoadTenantsAvailableToJoin'));
        setJoinTenantRows([]);
        return;
      }
      if (!joinedResult.ok) {
        notifyWarning(joinedResult.reason ?? adminText('failedToLoadJoinedTenants'));
        setJoinTenantRows([]);
        return;
      }
      const joinedTopUnits = new Set(
        normalizeTenants(joinedResult.data)
          .map((tenant) => tenant.topUnit)
          .filter((topUnit): topUnit is string => Boolean(topUnit)),
      );
      setJoinTenantRows(
        normalizeTenants(availableResult.data).map((tenant) => ({
          ...tenant,
          joined: Boolean(tenant.topUnit && joinedTopUnits.has(tenant.topUnit)),
        })),
      );
    } catch (error) {
      notifyError(
        error instanceof Error ? error.message : adminText('failedToLoadTenantsAvailableToJoin'),
      );
    } finally {
      setJoinTenantLoading(false);
    }
  }, [invoke, joinTenantQuery, notifyError, notifyWarning]);

  const applyJoinTenant = useCallback(
    async (
      row: AdminPersonalTenantRow,
      applyRemark?: string,
      options?: { refreshJoinTenant?: boolean },
    ): Promise<boolean> => {
      const result = await invoke('applyJoinTenant', {
        topUnit: row.topUnit,
        inviterUserCode: profile.userCode,
        applyType: 'U',
        ...(applyRemark ? { applyRemark } : {}),
      });
      if (!result.ok) {
        notifyError(result.reason ?? adminText('applicationFailed'));
        return false;
      }
      notifySuccess(adminText('applicationSubmitted'));
      if (options?.refreshJoinTenant !== false) {
        await openJoinTenant();
      }
      await refreshTenants('U');
      setTenantMode('U');
      return true;
    },
    [invoke, notifyError, notifySuccess, openJoinTenant, profile.userCode, refreshTenants],
  );

  const openReapplyTenant = useCallback(
    (tenant: AdminPersonalTenantRow) => {
      reapplyForm.resetFields();
      setReapplyTenant(tenant);
    },
    [reapplyForm],
  );

  const submitReapplyTenant = useCallback(async () => {
    if (!reapplyTenant || reapplySaving) return;
    const values = await reapplyForm.validateFields();
    setReapplySaving(true);
    try {
      const applied = await applyJoinTenant(
        reapplyTenant,
        String(values.applyRemark ?? '').trim(),
        { refreshJoinTenant: false },
      );
      if (applied) {
        setReapplyTenant(null);
        reapplyForm.resetFields();
      }
    } finally {
      setReapplySaving(false);
    }
  }, [applyJoinTenant, reapplyForm, reapplySaving, reapplyTenant]);

  const loginColumns: ColumnsType<AdminPersonalLoginInfoRow> = [
    { title: adminText('signedInAt'), dataIndex: 'loginTime', ellipsis: true },
    { title: adminText('signInDevice'), dataIndex: 'loginSource', ellipsis: true },
    {
      title: adminText('authenticationMethod'),
      dataIndex: 'loginType',
      ellipsis: true,
      render: (value: unknown) => loginTypeMap[String(value ?? '')] || String(value ?? '-'),
    },
    { title: adminText('signInIp'), dataIndex: 'loginIp', ellipsis: true },
    {
      title: adminText('automaticSignIn'),
      dataIndex: 'autoLogin',
      ellipsis: true,
      render: (value: unknown) => (
        <Tag color={value ? 'green' : 'default'}>
          {value ? adminText('automaticLoginEnabled') : adminText('notEnabled')}
        </Tag>
      ),
    },
    {
      title: adminText('operations'),
      dataIndex: 'operation',
      width: 70,
      className: 'admin-table__actions-cell',
      render: (_: unknown, row: AdminPersonalLoginInfoRow) => (
        <span className="admin-table__actions">
          {row.autoLogin ? (
            <Tooltip title={adminText('disableAutomaticLogin')}>
              <Popconfirm
                title={adminText('disableAutomaticSignIn')}
                onConfirm={() =>
                  void invoke('cancelAutoLogin', {
                    accessToken: row.accessToken,
                    userCode: row.userCode,
                    loginSource: row.loginSource,
                  })
                }
              >
                <Button size="small" className="admin-icon-button" icon={<X size={16} />} />
              </Popconfirm>
            </Tooltip>
          ) : null}
          <Tooltip title={adminText('deleteSignInInformation')}>
            <Popconfirm
              title={adminText('deleteThisSignInInformation')}
              onConfirm={() => void invoke('deleteLoginInfo', { loginSource: row.loginSource })}
            >
              <Button
                size="small"
                className="admin-icon-button admin-icon-button--danger"
                icon={<Trash2 size={16} />}
              />
            </Popconfirm>
          </Tooltip>
        </span>
      ),
    },
  ];

  return (
    <section className="admin-page admin-management-page">
      <ResizableSplitPane defaultLeftWidth={300}>
        <div className="admin-catalog-list" style={{ padding: 20, overflow: 'auto' }}>
          <div className="personal-settings-page__profile-main">
            <div className="personal-settings-page__profile-side">
              <Avatar
                size={64}
                {...(avatarUrl ? { src: avatarUrl } : {})}
                icon={<User size={28} />}
              />
              <div className="personal-settings-page__profile-head-text">
                <div className="personal-settings-page__name">
                  {profile.userName || adminText('unnamedUser')}
                </div>
              </div>
              <div className="personal-settings-page__profile-status">
                <Tag color={statusTag.color}>{statusTag.text}</Tag>
              </div>
            </div>
            <div className="personal-settings-page__profile-content">
              <Descriptions
                size="small"
                column={1}
                className="personal-settings-page__profile-desc"
                items={[
                  {
                    key: 'loginName',
                    label: adminText('loginName'),
                    children: profile.loginName || '-',
                  },
                  {
                    key: 'userCode',
                    label: adminText('codeLabel'),
                    children: profile.userCode || '-',
                  },
                  { key: 'phone', label: adminText('phone'), children: profile.phoneNumber || '-' },
                  { key: 'email', label: adminText('email'), children: profile.emailId || '-' },
                  { key: 'sex', label: adminText('gender'), children: sexLabel(profile.userSex) },
                  {
                    key: 'birthday',
                    label: adminText('birthday'),
                    children: formatBirthdayLabel(profile.userBirthday),
                  },
                  {
                    key: 'desc',
                    label: adminText('description'),
                    children: profile.userDesc || '-',
                  },
                ]}
              />
              <Space wrap className="personal-settings-page__actions">
                <AdminUploadBlock
                  fileList={[]}
                  uploading={avatarUploading}
                  onUpload={uploadAvatar}
                  variant="avatar"
                >
                  <Tooltip title={adminText('changeAvatar')}>
                    <Button
                      size="small"
                      className="admin-icon-button"
                      icon={<Camera size={16} />}
                      loading={avatarUploading}
                    />
                  </Tooltip>
                </AdminUploadBlock>
                <Tooltip title={adminText('editBasicInformation')}>
                  <Button
                    size="small"
                    className="admin-icon-button"
                    icon={<Pencil size={16} />}
                    onClick={() => setEditProfileOpen(true)}
                  />
                </Tooltip>
                <Tooltip title={adminText('changePhoneNumber')}>
                  <Button
                    size="small"
                    className="admin-icon-button"
                    icon={<Phone size={16} />}
                    onClick={() => {
                      phoneForm.resetFields();
                      setPhoneOpen(true);
                    }}
                  />
                </Tooltip>
                <Tooltip title={adminText('changeEmail')}>
                  <Button
                    size="small"
                    className="admin-icon-button"
                    icon={<Mail size={16} />}
                    onClick={() => {
                      emailForm.resetFields();
                      setEmailOpen(true);
                    }}
                  />
                </Tooltip>
                <Tooltip title={adminText('changeLoginName')}>
                  <Button
                    size="small"
                    className="admin-icon-button"
                    icon={<UserRoundCog size={16} />}
                    onClick={() => {
                      loginNameForm.resetFields();
                      setLoginNameOpen(true);
                    }}
                  />
                </Tooltip>
                <Tooltip title={adminText('changePassword')}>
                  <Button
                    size="small"
                    className="admin-icon-button"
                    icon={<KeyRound size={16} />}
                    onClick={() => {
                      passwordForm.resetFields();
                      setPasswordOpen(true);
                      void refreshPasswordCaptcha();
                    }}
                  />
                </Tooltip>
                <Tooltip title={adminText('deactivateAccount')}>
                  <Button
                    size="small"
                    className="admin-icon-button admin-icon-button--danger"
                    icon={<UserRoundX size={16} />}
                    onClick={openBlankOutAccount}
                  />
                </Tooltip>
              </Space>
            </div>
          </div>
        </div>

        <div className="admin-detail-panel personal-settings-page__right">
          <Tabs
            activeKey={tenantMode}
            onChange={(key) => setTenantMode(key as 'O' | 'U' | 'T')}
            items={[
              { key: 'O', label: adminText('organizationTeam') },
              { key: 'U', label: adminText('myApplications2') },
              { key: 'T', label: adminText('tenantInvitations') },
            ]}
            tabBarExtraContent={{
              right: (
                <div className="admin-menu-tools">
                  <Tooltip title={adminText('tenantMembershipRequests')}>
                    <Button
                      size="small"
                      className="admin-icon-button"
                      icon={<UserPlus size={16} />}
                      onClick={() => void openJoinTenant()}
                    />
                  </Tooltip>
                  <Tooltip title={adminText('refreshTenantInformation')}>
                    <Button
                      size="small"
                      className="admin-icon-button"
                      icon={<RefreshCw size={16} />}
                      onClick={() => void refreshTenants(tenantMode)}
                    />
                  </Tooltip>
                </div>
              ),
            }}
          />
          {tenantLoading ? (
            <div className="personal-settings-page__loading">
              <Spin />
            </div>
          ) : (
            <div className="personal-settings-page__tenant-grid">
              {tenantRows.length === 0 ? <Empty style={{ margin: '0 auto' }} /> : null}
              {tenantRows.map((item, index) => {
                const isTenantOwner =
                  tenantMode === 'O' &&
                  Boolean(item.ownUser && profile.userCode && item.ownUser === profile.userCode);
                return (
                  <Card
                    key={String(item.topUnit ?? index)}
                    className="personal-settings-page__tenant-item"
                  >
                    <div className="personal-settings-page__tenant-title">
                      {item.tenantName || adminText('unnamed')}
                    </div>
                    <div className="personal-settings-page__tenant-desc">
                      {item.tenantDesc || item.remarks || '-'}
                    </div>
                    {tenantMode === 'U' && item.applyRemark ? (
                      <Tag color="gold">
                        {adminText('applicationReason')}
                        {item.applyRemark}
                      </Tag>
                    ) : null}
                    {tenantMode === 'U' && item.applyState === 'R' ? (
                      <Tag color="red">
                        {adminText('rejected')}
                        {item.approveRemark || adminText('notProvided')}
                      </Tag>
                    ) : null}
                    <div className="personal-settings-page__tenant-actions">
                      {tenantMode === 'O' && isTenantOwner ? (
                        <Space size="small">
                          <Tooltip title={adminText('editInformation')}>
                            <Button
                              size="small"
                              className="admin-icon-button"
                              icon={<Pencil size={16} />}
                              onClick={() => void openEditTenant(item)}
                            />
                          </Tooltip>
                          <Tooltip title={adminText('transferTenant')}>
                            <Button
                              size="small"
                              className="admin-icon-button"
                              icon={<ShieldCheck size={16} />}
                              onClick={() => void openTransferTenant(item)}
                            />
                          </Tooltip>
                          <Tooltip title={adminText('deactivateTenant')}>
                            <Button
                              size="small"
                              className="admin-icon-button admin-icon-button--danger"
                              icon={<Trash2 size={16} />}
                              onClick={() => void openBlankOutTenant(item)}
                            />
                          </Tooltip>
                        </Space>
                      ) : tenantMode === 'O' ? (
                        <Tooltip title={adminText('leaveTenant')}>
                          <Popconfirm
                            title={adminText('leaveTenantConfirm', { name: item.tenantName || '' })}
                            onConfirm={async () => {
                              const result = await invoke('quitTenant', {
                                topUnit: item.topUnit,
                              });
                              if (result.ok) {
                                notifySuccess(adminText('leftTenant'));
                                notifyTenantListChanged();
                                await refreshTenants('O');
                                await refreshProfile();
                              } else {
                                notifyError(result.reason ?? adminText('failedToLeaveTheTenant'));
                              }
                            }}
                          >
                            <Button
                              size="small"
                              className="admin-icon-button admin-icon-button--danger"
                              icon={<LogOut size={16} />}
                            />
                          </Popconfirm>
                        </Tooltip>
                      ) : tenantMode === 'U' && item.applyState === 'R' ? (
                        <Tooltip title={adminText('applyAgain')}>
                          <Button
                            size="small"
                            className="admin-icon-button"
                            icon={<UserPlus size={16} />}
                            onClick={() => openReapplyTenant(item)}
                          />
                        </Tooltip>
                      ) : tenantMode === 'U' ? (
                        <Tooltip title={adminText('withdrawRequest')}>
                          <Popconfirm
                            title={adminText('withdrawTenantRequestConfirm', {
                              name: item.tenantName || '',
                            })}
                            onConfirm={async () => {
                              const result = await invoke('cancelJoinTenant', {
                                topUnit: item.topUnit,
                                userCode: profile.userCode,
                              });
                              if (result.ok) {
                                notifySuccess(adminText('withdrawn'));
                                await refreshTenants('U');
                                await refreshProfile();
                              } else {
                                notifyError(result.reason ?? adminText('withdrawalFailed'));
                              }
                            }}
                          >
                            <Button
                              size="small"
                              className="admin-icon-button admin-icon-button--danger"
                              icon={<Undo2 size={16} />}
                            />
                          </Popconfirm>
                        </Tooltip>
                      ) : (
                        <Space size="small">
                          <Tooltip title={adminText('accept')}>
                            <Popconfirm
                              title={adminText('approveTenantRequestConfirm', {
                                name: item.tenantName || '',
                              })}
                              onConfirm={async () => {
                                const result = await invoke('acceptTenant', {
                                  topUnit: item.topUnit,
                                  userCode: profile.userCode,
                                });
                                if (result.ok) {
                                  notifySuccess(adminText('accepted'));
                                  notifyTenantListChanged();
                                  await refreshTenants('T');
                                  await refreshProfile();
                                } else {
                                  notifyError(result.reason ?? adminText('operationFailed'));
                                }
                              }}
                            >
                              <Button
                                size="small"
                                className="admin-icon-button"
                                icon={<Check size={16} />}
                              />
                            </Popconfirm>
                          </Tooltip>
                          <Tooltip title={adminText('reject')}>
                            <Popconfirm
                              title={adminText('rejectTenantRequestConfirm', {
                                name: item.tenantName || '',
                              })}
                              onConfirm={async () => {
                                const result = await invoke('rejectTenant', {
                                  topUnit: item.topUnit,
                                  userCode: profile.userCode,
                                });
                                if (result.ok) {
                                  notifySuccess(adminText('rejected2'));
                                  await refreshTenants('T');
                                  await refreshProfile();
                                } else {
                                  notifyError(result.reason ?? adminText('operationFailed'));
                                }
                              }}
                            >
                              <Button
                                size="small"
                                className="admin-icon-button admin-icon-button--danger"
                                icon={<X size={16} />}
                              />
                            </Popconfirm>
                          </Tooltip>
                        </Space>
                      )}
                    </div>
                  </Card>
                );
              })}
              {tenantMode === 'O' ? (
                <Card
                  className="personal-settings-page__tenant-item personal-settings-page__tenant-create-card"
                  onClick={() => void handleCreateTenantEntryClick()}
                >
                  <Plus size={18} />
                  {createTenantEntryLoading ? adminText('checking') : adminText('createTenant')}
                </Card>
              ) : null}
            </div>
          )}
          <Table
            className="admin-table--compact"
            size="small"
            rowKey={(row) => String(row.loginSource ?? row.loginTime ?? Math.random())}
            loading={loginLoading}
            dataSource={loginRows}
            columns={loginColumns}
            pagination={false}
            tableLayout="fixed"
            style={{ overflow: 'visible', display: 'block', marginTop: 10 }}
          />
        </div>
      </ResizableSplitPane>

      <Modal
        title={adminText('editBasicInformation')}
        open={editProfileOpen}
        centered
        width={400}
        mask={{ closable: false }}
        destroyOnHidden
        onOk={() => void submitProfile()}
        onCancel={() => setEditProfileOpen(false)}
      >
        <Form
          form={profileForm}
          className="admin-modal-form"
          labelCol={{ span: 4 }}
          initialValues={{
            userName: profile.userName,
            userSex: profile.userSex,
            userBirthday: normalizeBirthdayValue(profile.userBirthday),
            userDesc: profile.userDesc,
          }}
        >
          <Form.Item
            name="userName"
            label={adminText('userName')}
            rules={[{ required: true, message: adminText('enterYourName') }]}
          >
            <Input />
          </Form.Item>
          <Form.Item name="userSex" label={adminText('gender')}>
            <Radio.Group
              options={[
                { label: adminText('male'), value: 'M' },
                { label: adminText('female'), value: 'W' },
              ]}
            />
          </Form.Item>
          <Form.Item name="userBirthday" label={adminText('birthday')}>
            <DatePicker
              style={{ width: '100%' }}
              format="YYYY-MM-DD"
              placeholder={adminText('selectYourBirthday')}
            />
          </Form.Item>
          <Form.Item name="userDesc" label={adminText('description')}>
            <Input.TextArea rows={3} />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title={adminText('changePhoneNumber')}
        open={phoneOpen}
        centered
        width={400}
        mask={{ closable: false }}
        destroyOnHidden
        onOk={() => void submitPhone()}
        onCancel={() => setPhoneOpen(false)}
      >
        <Form
          form={phoneForm}
          clearOnDestroy
          autoComplete="off"
          className="admin-modal-form"
          labelCol={{ span: 5 }}
        >
          <Form.Item
            label={adminText('phoneNumber')}
            name="phoneNumber"
            rules={[
              { required: true, message: adminText('enterAPhoneNumber') },
              { validator: async (_, value) => validateAdminRule('phone', value) },
            ]}
          >
            <Input />
          </Form.Item>
          <Form.Item
            label={adminText('verificationCode')}
            name="verifyCode"
            rules={[{ required: true, message: adminText('enterAVerificationCode') }]}
          >
            <Input
              suffix={
                <Button
                  type="link"
                  size="small"
                  disabled={verifyCountdown > 0}
                  onClick={async () => {
                    try {
                      await phoneForm.validateFields(['phoneNumber']);
                      await openVerifyModal(
                        'C',
                        String(phoneForm.getFieldValue('phoneNumber') ?? ''),
                      );
                    } catch {
                      // Let antd show field validation message.
                    }
                  }}
                >
                  {verifyCountdown > 0 ? `${verifyCountdown}s` : adminText('sendVerificationCode')}
                </Button>
              }
            />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title={adminText('changeEmail')}
        open={emailOpen}
        centered
        width={400}
        mask={{ closable: false }}
        destroyOnHidden
        onOk={() => void submitEmail()}
        onCancel={() => setEmailOpen(false)}
      >
        <Form
          form={emailForm}
          clearOnDestroy
          autoComplete="off"
          className="admin-modal-form"
          labelCol={{ span: 5 }}
        >
          <Form.Item
            label={adminText('email')}
            name="emailId"
            rules={[
              { required: true, message: adminText('enterAnEmailAddress') },
              { validator: async (_, value) => validateAdminRule('email', value) },
            ]}
          >
            <Input />
          </Form.Item>
          <Form.Item
            label={adminText('verificationCode')}
            name="verifyCode"
            rules={[{ required: true, message: adminText('enterAVerificationCode') }]}
          >
            <Input
              suffix={
                <Button
                  type="link"
                  size="small"
                  disabled={verifyCountdown > 0}
                  onClick={async () => {
                    try {
                      await emailForm.validateFields(['emailId']);
                      await openVerifyModal('C', String(emailForm.getFieldValue('emailId') ?? ''));
                    } catch {
                      // Let antd show field validation message.
                    }
                  }}
                >
                  {verifyCountdown > 0 ? `${verifyCountdown}s` : adminText('sendVerificationCode')}
                </Button>
              }
            />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title={adminText('changeLoginName')}
        open={loginNameOpen}
        centered
        width={400}
        mask={{ closable: false }}
        destroyOnHidden
        onOk={() => void submitLoginName()}
        onCancel={() => setLoginNameOpen(false)}
      >
        <Form
          form={loginNameForm}
          clearOnDestroy
          autoComplete="off"
          className="admin-modal-form"
          labelCol={{ span: 6 }}
          initialValues={{ verifyChannel: 'P' }}
        >
          <Form.Item
            label={adminText('newLoginName')}
            name="loginName"
            rules={[
              { required: true, message: adminText('enterANewLoginName') },
              {
                validator: async (_, value) =>
                  validateAdminRule('loginName', value, adminText('newLoginName')),
              },
            ]}
          >
            <Input />
          </Form.Item>
          <Form.Item
            label={adminText('deliveryMethod')}
            name="verifyChannel"
            rules={[{ required: true, message: adminText('selectADeliveryMethod') }]}
          >
            <Radio.Group
              options={[
                { label: adminText('phone'), value: 'P' },
                { label: adminText('email'), value: 'E' },
              ]}
            />
          </Form.Item>
          <Form.Item
            label={adminText('verificationCode')}
            name="verifyCode"
            rules={[{ required: true, message: adminText('enterAVerificationCode') }]}
          >
            <Input
              suffix={
                <Button
                  type="link"
                  size="small"
                  disabled={verifyCountdown > 0}
                  onClick={async () => {
                    try {
                      await loginNameForm.validateFields(['verifyChannel']);
                      await openVerifyModal(
                        'V',
                        String(loginNameForm.getFieldValue('verifyChannel') ?? ''),
                      );
                    } catch {
                      // Let antd show field validation message.
                    }
                  }}
                >
                  {verifyCountdown > 0 ? `${verifyCountdown}s` : adminText('sendVerificationCode')}
                </Button>
              }
            />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title={adminText('changePassword')}
        open={passwordOpen}
        centered
        width={400}
        mask={{ closable: false }}
        destroyOnHidden
        onOk={() => void submitPassword()}
        onCancel={() => setPasswordOpen(false)}
      >
        <Form
          form={passwordForm}
          className="admin-modal-form"
          labelCol={{ span: 6 }}
          clearOnDestroy
          autoComplete="off"
        >
          <Form.Item
            label={adminText('currentPassword')}
            name="password"
            rules={[{ required: true, message: adminText('enterYourCurrentPassword') }]}
          >
            <Input.Password />
          </Form.Item>
          <Form.Item
            label={adminText('newPassword')}
            name="newPassword"
            rules={[
              { required: true, message: adminText('enterANewPassword') },
              {
                validator: async (_, value) =>
                  validateAdminRule('password', value, adminText('newPassword')),
              },
            ]}
          >
            <Input.Password />
          </Form.Item>
          <Form.Item
            label={adminText('confirmPassword')}
            name="password2"
            dependencies={['newPassword']}
            rules={[
              { required: true, message: adminText('enterTheNewPasswordAgain') },
              ({ getFieldValue }) => ({
                validator(_, value) {
                  if (!value || getFieldValue('newPassword') === value) {
                    return Promise.resolve();
                  }
                  return Promise.reject(createDisplayError(() => adminText('passwordsDoNotMatch')));
                },
              }),
            ]}
          >
            <Input.Password />
          </Form.Item>
          <Form.Item
            label={adminText('verificationCode')}
            name="checkCode"
            rules={[{ required: true, message: adminText('enterAVerificationCode') }]}
          >
            <Input
              placeholder={adminText('enterAVerificationCode')}
              autoComplete="off"
              suffix={
                <button
                  type="button"
                  onClick={() => void refreshPasswordCaptcha()}
                  title={adminText('clickToRefreshTheCaptcha')}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    width: 72,
                    height: 22,
                    border: 'none',
                    background: 'transparent',
                    overflow: 'hidden',
                    cursor: 'pointer',
                    padding: 0,
                  }}
                >
                  {passwordCaptchaLoading ? (
                    <Spin size="small" />
                  ) : passwordCaptchaUrl ? (
                    <Image
                      src={passwordCaptchaUrl}
                      alt={adminText('verificationCode')}
                      width={72}
                      height={22}
                      preview={false}
                      style={{ objectFit: 'contain' }}
                    />
                  ) : (
                    <span style={{ fontSize: 12, color: 'var(--locode-color-primary, #2563eb)' }}>
                      {adminText('clickToRefresh')}
                    </span>
                  )}
                </button>
              }
            />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title={adminText('deactivateAccount')}
        open={blankOutAccountOpen}
        centered
        width={440}
        mask={{ closable: false }}
        forceRender
        destroyOnHidden
        confirmLoading={blankOutAccountSaving}
        okText={adminText('confirmAccountClosure')}
        okButtonProps={{ danger: true, disabled: !profile.phoneNumber && !profile.emailId }}
        onOk={() => void submitBlankOutAccount()}
        onCancel={() => setBlankOutAccountOpen(false)}
      >
        <Form form={blankOutAccountForm} className="admin-modal-form" labelCol={{ span: 5 }}>
          <div className="admin-current-tenant-page__alert">
            <AlertTriangle size={16} />
            <span>{adminText('closingThisAccountIsIrreversibleConfirmThatYouWantToProceed')}</span>
          </div>
          {!profile.phoneNumber && !profile.emailId ? (
            <div className="personal-settings-page__account-danger-text">
              <AlertTriangle size={16} />
              {adminText(
                'thisAccountHasNoPhoneNumberOrEmailAddressAClosureVerificationCodeCannotBeSent',
              )}
            </div>
          ) : null}
          <Form.Item
            label={adminText('deliveryMethod')}
            name="verifyChannel"
            rules={[{ required: true, message: adminText('selectADeliveryMethod') }]}
          >
            <Radio.Group
              options={[
                { label: adminText('phone'), value: 'P', disabled: !profile.phoneNumber },
                { label: adminText('email'), value: 'E', disabled: !profile.emailId },
              ]}
            />
          </Form.Item>
          <Form.Item
            label={adminText('verificationCode')}
            name="verifyCode"
            rules={[{ required: true, message: adminText('enterAVerificationCode') }]}
          >
            <Input
              suffix={
                <Button
                  type="link"
                  size="small"
                  disabled={verifyCountdown > 0 || (!profile.phoneNumber && !profile.emailId)}
                  onClick={async () => {
                    try {
                      await blankOutAccountForm.validateFields(['verifyChannel']);
                      await openVerifyModal(
                        'V',
                        String(blankOutAccountForm.getFieldValue('verifyChannel') ?? ''),
                      );
                    } catch {
                      // Let antd show field validation message.
                    }
                  }}
                >
                  {verifyCountdown > 0 ? `${verifyCountdown}s` : adminText('sendVerificationCode')}
                </Button>
              }
            />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title={adminText('sendVerificationCodeTitle', {
          target: !verifyRequest
            ? ''
            : verifyRequest.sendValue === 'P'
              ? adminText('phone')
              : verifyRequest.sendValue === 'E'
                ? adminText('email')
                : verifyRequest.sendValue,
        })}
        open={verifyModalOpen}
        centered
        mask={{ closable: false }}
        forceRender
        destroyOnHidden
        width={300}
        footer={null}
        onCancel={() => {
          setVerifyModalOpen(false);
          verifyForm.resetFields();
        }}
      >
        <Form form={verifyForm} className="admin-modal-form" onFinish={() => void sendVerify()}>
          <Form.Item
            name="captchaCode"
            rules={[{ required: true, message: adminText('enterTheCaptcha') }]}
          >
            <Space.Compact block>
              <Input
                placeholder={adminText('enterTheCaptcha')}
                suffix={
                  <button
                    type="button"
                    onClick={() => void refreshVerifyCaptcha()}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      width: 72,
                      height: 22,
                      border: 'none',
                      background: 'transparent',
                      overflow: 'hidden',
                      cursor: 'pointer',
                      padding: 0,
                    }}
                  >
                    {verifyCaptchaLoading ? (
                      <Spin size="small" />
                    ) : verifyCaptchaUrl ? (
                      <Image
                        src={verifyCaptchaUrl}
                        alt={adminText('captcha')}
                        width={72}
                        height={22}
                        preview={false}
                        style={{ objectFit: 'contain' }}
                      />
                    ) : (
                      <span style={{ fontSize: 12, color: 'var(--locode-color-primary, #2563eb)' }}>
                        {adminText('clickToRefresh')}
                      </span>
                    )}
                  </button>
                }
              />
              <Button type="primary" htmlType="submit" loading={verifyModalLoading}>
                {adminText('send')}
              </Button>
            </Space.Compact>
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title={tenantEditorTitle}
        open={Boolean(tenantEditorMode)}
        centered
        mask={{ closable: false }}
        forceRender
        destroyOnHidden
        confirmLoading={tenantEditorSaving}
        okText={tenantEditorIsCreate ? adminText('create2') : adminText('save')}
        onOk={() => void submitTenantEditor()}
        onCancel={closeTenantEditor}
      >
        <Form form={tenantForm} className="admin-modal-form" labelCol={{ span: 4 }}>
          <Form.Item name="ownUser" hidden>
            <Input />
          </Form.Item>
          {tenantEditorIsCreate ? (
            <Form.Item label={adminText('owner')} className="admin-modal-form__span-2">
              <Input
                value={
                  profile.userName
                    ? `${profile.userName}（${profile.userCode || '-'}）`
                    : profile.userCode || '-'
                }
                readOnly
              />
            </Form.Item>
          ) : null}
          <Form.Item
            name="tenantName"
            label={adminText('tenantName')}
            rules={[{ required: true, message: adminText('enterTenantName') }]}
          >
            <Input placeholder={adminText('enterTenantName')} maxLength={60} />
          </Form.Item>
          <Form.Item name="tenantDesc" label={adminText('description')}>
            <Input.TextArea rows={3} placeholder={adminText('enterADescription')} maxLength={200} />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title={adminText('transferTenant')}
        open={Boolean(transferTenant)}
        centered
        mask={{ closable: false }}
        forceRender
        destroyOnHidden
        confirmLoading={transferTenantSaving}
        onCancel={closeTransferTenant}
        onOk={() => void submitTransferTenant()}
      >
        <Form<AdminTenantTransferFormValues>
          form={transferTenantForm}
          labelCol={{ span: 4 }}
          className="admin-modal-form"
        >
          <Form.Item name="tenantName" label={adminText('tenantName')}>
            <Input readOnly />
          </Form.Item>
          <Form.Item name="userName" label={adminText('currentOwner')}>
            <AdminUsersBlock
              pageModule={pageModule}
              pluginContext={pluginContext}
              disabled
              allowClear={false}
              popupMatchSelectWidth={false}
            />
          </Form.Item>
          <Form.Item
            name="userCode"
            label={adminText('newOwner')}
            rules={[{ required: true, message: adminText('selectTheNewOwner') }]}
          >
            <AdminUsersBlock
              pageModule={pageModule}
              pluginContext={pluginContext}
              allowClear={false}
              popupMatchSelectWidth={false}
              disabledValues={
                transferTenant?.ownUser
                  ? [transferTenant.ownUser]
                  : profile.userCode
                    ? [profile.userCode]
                    : []
              }
            />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title={adminText('deactivateTenant')}
        open={Boolean(blankOutTenant)}
        centered
        mask={{ closable: false }}
        forceRender
        destroyOnHidden
        confirmLoading={blankOutTenantSaving}
        onCancel={closeBlankOutTenant}
        onOk={() => void submitBlankOutTenant()}
      >
        <Form<AdminTenantBlankOutFormValues>
          form={blankOutTenantForm}
          labelCol={{ span: 4 }}
          className="admin-modal-form"
        >
          <div className="admin-current-tenant-page__alert">
            <AlertTriangle size={16} />
            <span>{adminText('closingThisTenantIsIrreversibleConfirmThatYouWantToProceed')}</span>
          </div>
          <Form.Item
            name="tenantName"
            label={adminText('tenantName')}
            rules={[
              { required: true, message: adminText('enterTenantName') },
              {
                validator: (_, value) =>
                  value === blankOutTenant?.tenantName
                    ? Promise.resolve()
                    : Promise.reject(
                        createDisplayError(() => adminText('theCurrentTenantNameDoesNotMatch')),
                      ),
              },
            ]}
          >
            <Input />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title={adminText('reapplyTenantTitle', {
          suffix: reapplyTenant?.tenantName ? `：${reapplyTenant.tenantName}` : '',
        })}
        open={Boolean(reapplyTenant)}
        centered
        mask={{ closable: false }}
        forceRender
        destroyOnHidden
        confirmLoading={reapplySaving}
        okText={adminText('submitApplication')}
        onOk={() => void submitReapplyTenant()}
        onCancel={() => {
          setReapplyTenant(null);
          reapplyForm.resetFields();
        }}
      >
        <Form form={reapplyForm} labelCol={{ span: 4 }} className="admin-modal-form">
          <Form.Item
            name="applyRemark"
            label={adminText('applicationReason2')}
            rules={[{ required: true, message: adminText('enterAnApplicationReason') }]}
          >
            <Input.TextArea rows={3} placeholder={adminText('enterAnApplicationReason')} />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title={adminText('searchAndApplyToJoinATenant')}
        open={joinTenantOpen}
        width={700}
        mask={{ closable: false }}
        centered
        destroyOnHidden
        footer={null}
        onCancel={() => setJoinTenantOpen(false)}
      >
        <Space style={{ marginBottom: 12 }} align="center">
          <Input
            allowClear
            placeholder={adminText('enterTenantName')}
            value={joinTenantQuery}
            onChange={(event) => setJoinTenantQuery(getAdminInputEventValue(event))}
            onPressEnter={() => void openJoinTenant()}
          />
          <Button type="primary" onClick={() => void openJoinTenant()}>
            {adminText('search')}
          </Button>
        </Space>
        {joinTenantLoading ? (
          <Spin />
        ) : joinTenantRows.length ? (
          <Table
            className="admin-table--compact"
            size="small"
            pagination={false}
            rowKey={(row) => String(row.topUnit ?? Math.random())}
            dataSource={joinTenantRows}
            tableLayout="fixed"
            columns={[
              { title: adminText('name'), dataIndex: 'tenantName' },
              { title: adminText('description'), dataIndex: 'tenantDesc' },
              {
                title: adminText('operations'),
                dataIndex: 'operation',
                width: 70,
                className: 'admin-table__actions-cell',
                render: (_: unknown, row: AdminPersonalTenantRow) =>
                  row.joined ? (
                    <span className="admin-table__actions">
                      <Tag color="green">{adminText('joined')}</Tag>
                    </span>
                  ) : row.applied ? (
                    <Tag color="green">{adminText('applied')}</Tag>
                  ) : (
                    <span className="admin-table__actions">
                      <Tooltip title={adminText('apply')}>
                        <Popconfirm
                          title={adminText('joinTenantConfirm', { name: row.tenantName || '' })}
                          onConfirm={() => void applyJoinTenant(row)}
                        >
                          <Button
                            size="small"
                            className="admin-icon-button"
                            icon={<UserPlus size={16} />}
                          />
                        </Popconfirm>
                      </Tooltip>
                    </span>
                  ),
              },
            ]}
          />
        ) : (
          <div className="admin-empty">{adminText('noMatchingTenants')}</div>
        )}
      </Modal>
    </section>
  );
}
