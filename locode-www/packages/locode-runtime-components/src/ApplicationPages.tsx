import {
  createContext,
  useContext,
  useEffect,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';
import { Alert, Button, Form, Input, Menu, Select, Spin } from 'antd';
import type { MenuProps } from 'antd';
import { runtimeComponentText } from './i18n';
import { useCurrentLocale } from '@shenbi/i18n';

export interface ApplicationLoginValues {
  username: string;
  password: string;
  checkCode?: string;
  mode: 'password' | 'ldap';
  directoryId?: string;
}

export interface ApplicationLoginState {
  captchaEnabled?: boolean | undefined;
  loginConfigLoading?: boolean | undefined;
  submitting: boolean;
  error?: string | undefined;
  captchaUrl?: string | undefined;
  directories?: readonly { directoryId: string; directoryName: string }[] | undefined;
  directoriesLoading?: boolean | undefined;
  onLogin: (values: ApplicationLoginValues) => Promise<void>;
  onRefreshCaptcha: () => Promise<string>;
}

export interface ApplicationPageHost {
  menuSelectedKeys?: string[] | undefined;
  onMenuClick?: ((key: string) => void) | undefined;
  configuration?: Record<string, unknown> | undefined;
  auth?: { status: 'authenticated' | 'unauthenticated'; user?: unknown } | undefined;
  outlet?: ReactNode;
  menuItems?: MenuProps['items'];
  currentPageId?: string | undefined;
  /** Visible menu owning the current navigation; never an authorization source. */
  menuPageId?: string | undefined;
  menuOpenKeys?: string[] | undefined;
  onMenuOpenChange?: ((keys: string[]) => void) | undefined;
  menuLoading?: boolean | undefined;
  onNavigate?: ((pageId: string) => void) | undefined;
  userMenu?: ReactNode;
  imEnabled?: boolean | undefined;
  imPlacement?: string | undefined;
  onImContainer?: ((container: HTMLDivElement | null) => void) | undefined;
  login?: ApplicationLoginState | undefined;
  registerSlot?: ((slot: 'outlet' | 'im') => () => void) | undefined;
  claimOutlet?: (() => { allowed: boolean; release: () => void }) | undefined;
}

export const ApplicationPageHostContext = createContext<ApplicationPageHost | undefined>(undefined);
export const ApplicationPageHostProvider = ApplicationPageHostContext.Provider;
export function useApplicationPageHost() {
  return useContext(ApplicationPageHostContext);
}

type PresentationProps = { className?: string | undefined; style?: CSSProperties | undefined };

export function ApplicationOutlet({ className, style }: PresentationProps) {
  useCurrentLocale();
  const host = useApplicationPageHost();
  const [allowed, setAllowed] = useState(false);
  useEffect(() => {
    if (!host?.claimOutlet) {
      setAllowed(true);
      return host?.registerSlot?.('outlet');
    }
    const claim = host.claimOutlet();
    setAllowed(claim.allowed);
    return claim.release;
  }, [host?.claimOutlet, host?.registerSlot]);
  return (
    <div className={className} style={style} data-application-outlet="true">
      {host ? (allowed ? host.outlet : null) : runtimeComponentText('applicationOutletPreview')}
    </div>
  );
}

export function ApplicationMenu({
  className,
  style,
  mode = 'inline',
}: PresentationProps & { mode?: MenuProps['mode'] }) {
  useCurrentLocale();
  const host = useApplicationPageHost();
  if (!host)
    return (
      <div className={className} style={style}>
        {runtimeComponentText('applicationMenuPreview')}
      </div>
    );
  return (
    <Spin spinning={Boolean(host.menuLoading)}>
      <Menu
        className={className}
        style={style}
        mode={mode}
        items={host.menuItems ?? []}
        selectedKeys={host.menuSelectedKeys ?? (host.menuPageId ? [`page-${host.menuPageId}`] : [])}
        {...(host.menuOpenKeys ? { openKeys: host.menuOpenKeys } : {})}
        {...(host.onMenuOpenChange ? { onOpenChange: host.onMenuOpenChange } : {})}
        onClick={({ key }) => {
          if (host.onMenuClick) {
            host.onMenuClick(key);
            return;
          }
          if (key.startsWith('page-')) host.onNavigate?.(key.slice(5));
        }}
      />
    </Spin>
  );
}

export function ApplicationUserMenu({ className, style }: PresentationProps) {
  useCurrentLocale();
  const host = useApplicationPageHost();
  return (
    <div className={className} style={style}>
      {host ? host.userMenu : runtimeComponentText('applicationUserMenuPreview')}
    </div>
  );
}

export function ApplicationImEntry({ className, style }: PresentationProps) {
  useCurrentLocale();
  const host = useApplicationPageHost();
  useEffect(() => host?.registerSlot?.('im'), [host?.registerSlot]);
  if (!host)
    return (
      <div className={className} style={style}>
        {runtimeComponentText('applicationImPreview')}
      </div>
    );
  return (
    <div
      className={className}
      style={style}
      ref={host.onImContainer}
      data-application-im-entry="true"
    />
  );
}

export function ApplicationLoginForm({ className, style }: PresentationProps) {
  useCurrentLocale();
  const host = useApplicationPageHost();
  const login = host?.login;
  const [mode, setMode] = useState<'password' | 'ldap'>('password');
  useEffect(() => {
    if (login && login.captchaEnabled !== false && !login.loginConfigLoading && !login.captchaUrl)
      void login.onRefreshCaptcha().catch(() => undefined);
  }, [login?.onRefreshCaptcha, login?.captchaEnabled, login?.loginConfigLoading]);
  return (
    <div className={className} style={style}>
      {login?.error && <Alert type="error" showIcon title={login.error} />}
      <Form
        layout="vertical"
        onFinish={({ checkCode, ...values }) =>
          void login
            ?.onLogin({
              ...values,
              mode,
              ...(login.captchaEnabled !== false && checkCode ? { checkCode } : {}),
            })
            .catch(() => undefined)
        }
      >
        {Boolean(login?.directories?.length) && (
          <Select
            value={mode}
            onChange={setMode}
            options={[
              { value: 'password', label: runtimeComponentText('applicationPasswordLogin') },
              { value: 'ldap', label: runtimeComponentText('applicationDirectoryLogin') },
            ]}
          />
        )}
        {mode === 'ldap' && (
          <Form.Item name="directoryId" rules={[{ required: true }]}>
            <Select
              loading={Boolean(login?.directoriesLoading)}
              options={
                login?.directories?.map((item) => ({
                  value: item.directoryId,
                  label: item.directoryName,
                })) ?? []
              }
            />
          </Form.Item>
        )}
        <Form.Item name="username" rules={[{ required: true }]}>
          <Input
            autoComplete="username"
            placeholder={runtimeComponentText('applicationUsername')}
          />
        </Form.Item>
        <Form.Item name="password" rules={[{ required: true }]}>
          <Input.Password
            autoComplete="current-password"
            placeholder={runtimeComponentText('applicationPassword')}
          />
        </Form.Item>
        {login?.captchaEnabled !== false && !login?.loginConfigLoading && (
          <Form.Item name="checkCode" rules={[{ required: true }]}>
            <Input placeholder={runtimeComponentText('applicationCaptcha')} />
          </Form.Item>
        )}
        {login?.captchaEnabled !== false && !login?.loginConfigLoading && login?.captchaUrl && (
          <Button type="text" onClick={() => void login.onRefreshCaptcha().catch(() => undefined)}>
            <img src={login.captchaUrl} alt={runtimeComponentText('applicationCaptcha')} />
          </Button>
        )}
        <Button
          block
          htmlType="submit"
          type="primary"
          loading={Boolean(login?.submitting)}
          disabled={!login || Boolean(login.loginConfigLoading)}
        >
          {runtimeComponentText('applicationLogin')}
        </Button>
      </Form>
    </div>
  );
}
