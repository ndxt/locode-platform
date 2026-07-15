import { message, Tabs } from 'antd';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { authApi, ldapApi, userDirectoryApi } from '@/api';
import { type CaptchaRef, type ModalRef, Captcha, Form } from '@/components';
import { useStore } from '@/store';
import { delCache, getCache, setCache, getDeviceFingerprint, getSecret, setSecret } from '@/utils';
import { enterpriseLoginItems, loginItems } from './form_items';
import SetPassword from './operation/SetPassword';
import './style.less';
import type {
  DirectoryOption,
  LastRoute,
  LdapDirectoryListPayload,
  LoginForm,
  LoginInfo,
  LoginMode,
  LoginPayload,
  SaveMeMap,
} from './types';

function getRedirectPath(): string {
  const lastRoute = getCache<LastRoute>('lastRoute');
  if (lastRoute?.pathname && !['/', '/login'].includes(lastRoute.pathname)) {
    return lastRoute.pathname;
  }
  return '/application';
}

function saveRememberMe(formData: LoginForm, loginInfo: LoginInfo | undefined): void {
  const username = String(formData.username ?? '');
  if (!username) return;

  if (formData.autoLogin) {
    setCache('saveMe', {
      [username]: {
        username,
        userCode: loginInfo?.userCode,
        loginSource: loginInfo?.loginSource,
        pwd: setSecret(String(formData.password ?? '')),
      },
    });
  } else {
    delCache('saveMe', username);
  }
}

function applyAccessToken(payload: LoginPayload, setAccessToken: (token: string) => void): void {
  const maybeToken = payload.data?.lastAccessToken ?? payload.data?.accessToken ?? '';
  if (payload.code !== 0) return;
  if (maybeToken) setCache('accessToken', maybeToken);
  const token = getCache<string>('accessToken') ?? maybeToken ?? '';
  if (token) setAccessToken(token);
}

export default function LoginPage() {
  const navigate = useNavigate();
  const captchaRef = useRef<CaptchaRef>(null);
  const setPasswordRef = useRef<ModalRef>(null);
  const [mode, setMode] = useState<LoginMode>('password');
  const [loading, setLoading] = useState(false);
  const [formData, setFormData] = useState<LoginForm>({
    username: '',
    password: '',
    checkCode: '',
    autoLogin: false,
  });
  const [directoryOptions, setDirectoryOptions] = useState<DirectoryOption[]>([]);

  const setAccessToken = useStore((state) => state.setAccessToken);
  const reloadUser = useStore((state) => state.reloadUser);

  useEffect(() => {
    userDirectoryApi
      .listCanLogin()
      .then((response) => {
        const payload = response?.data as LdapDirectoryListPayload | undefined;
        if (payload?.code === 0 && Array.isArray(payload.data)) {
          const options = payload.data
            .filter((item) => {
              const directoryType = String(item.directoryType ?? 'LDAP');
              return directoryType.toUpperCase() === 'LDAP';
            })
            .map((item) => ({
              label: String(item.directoryName ?? item.name ?? ''),
              value: String(item.directoryId ?? item.id ?? ''),
            }));
          setDirectoryOptions(options.filter((item) => item.value));

          const savedDirectoryId = getCache<string>('lastDirectoryId');
          if (savedDirectoryId) {
            setFormData((prev) => ({ ...prev, directoryId: savedDirectoryId }));
          }
        }
      })
      .catch(() => null);
  }, []);

  const onChangeName = (event: { username?: string }): void => {
    const username = String(event?.username ?? '');
    const saveMe = getCache<SaveMeMap>('saveMe') || {};
    const row = saveMe[username];
    if (row?.pwd) {
      setFormData((prev) => ({
        ...prev,
        username,
        password: getSecret(row.pwd || ''),
        autoLogin: true,
      }));
    } else {
      setFormData((prev) => ({
        ...prev,
        username,
        password: '',
        autoLogin: false,
      }));
    }
  };

  const formItems = useMemo(
    () =>
      mode === 'enterprise'
        ? enterpriseLoginItems({
            loading,
            onChangeName,
            captchaNode: <Captcha ref={captchaRef} />,
            directoryOptions,
          })
        : loginItems({ loading, onChangeName, captchaNode: <Captcha ref={captchaRef} /> }),
    [directoryOptions, loading, mode],
  );

  const onSubmit = async (values: LoginForm): Promise<void> => {
    setLoading(true);
    try {
      const username = String(values.username ?? '');
      const password = String(values.password ?? '');
      const checkCode = String(values.checkCode ?? '');
      const loginSource = getDeviceFingerprint();
      const prefix = (window as any).$AESLogin ? 'aescbc:' : 'encode:';

      const encodedUsername = `${prefix}${setSecret(username)}`;
      const encodedPassword = `${prefix}${setSecret(password)}`;
      const baseParams = {
        username: encodedUsername,
        password: encodedPassword,
        checkCode,
        autoLogin: !!values.autoLogin,
        loginSource,
      };

      let payload: LoginPayload;
      if (mode === 'enterprise') {
        const directoryId = String(values.directoryId ?? '');
        const response = await ldapApi.login({ ...baseParams, directoryId });
        payload = (response?.data ?? {}) as LoginPayload;
        if (payload.code === 0) setCache('lastDirectoryId', directoryId);
      } else {
        const response = await authApi.login(baseParams);
        payload = (response?.data ?? {}) as LoginPayload;
      }
      applyAccessToken(payload, setAccessToken);

      if (payload.code !== 0) {
        message.error(payload.message || '登录失败');
        setFormData((prev) => ({ ...prev, checkCode: '' }));
        await captchaRef.current?.loadCaptcha();
        return;
      }

      let loginInfo: LoginInfo | undefined;
      try {
        const userInfo = await reloadUser('info');
        loginInfo = userInfo.loginInfo as LoginInfo | undefined;
      } catch {
        message.warning('登录成功，但用户信息加载失败，请重试');
      }

      saveRememberMe(values, loginInfo);
      navigate(getRedirectPath());
    } catch (error: any) {
      message.error(error?.message || '登录失败');
      setFormData((prev) => ({ ...prev, checkCode: '' }));
      await captchaRef.current?.loadCaptcha();
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="login_bg">
      <div className="login_form_panel">
        <Tabs
          activeKey={mode}
          onChange={(key) => setMode(key as LoginMode)}
          items={[
            { key: 'password', label: '密码登录' },
            { key: 'enterprise', label: '企业账号登录' },
          ]}
        />
        <Form items={formItems} data={formData} onChange={setFormData} onFinish={onSubmit} />
        <div className="other">
          <a onClick={() => navigate('/retrieve')}>忘记密码？</a>
          <a onClick={() => navigate('/register')}>注册账号</a>
        </div>
      </div>
      <SetPassword ref={setPasswordRef} username={formData.username ?? ''} />
    </div>
  );
}
