import { LockOutlined, LoginOutlined } from '@ant-design/icons';
import type { RuntimeAccessErrorKind } from '@shenbi/engine';
import { useCurrentLocale } from '@shenbi/i18n';
import { Button, Result, Space } from 'antd';
import { accessFeedbackText } from './access-feedback-text';

export interface RuntimeAccessFeedbackProps {
  kind: RuntimeAccessErrorKind;
  pageName?: string | undefined;
  onBack?: (() => void) | undefined;
  onLogin?: (() => void) | undefined;
}

/** Shared permission feedback contains only user-facing copy, never a server error detail. */
export function RuntimeAccessFeedback({
  kind,
  pageName,
  onBack,
  onLogin,
}: RuntimeAccessFeedbackProps) {
  useCurrentLocale();
  const login = kind === 'login';
  const Icon = login ? LoginOutlined : LockOutlined;
  const back = onBack ?? (() => window.history.back());
  return (
    <section
      role="alert"
      aria-live="polite"
      data-testid="runtime-access-feedback"
      data-access-kind={kind}
      data-runtime-access-feedback={kind}
      style={{
        boxSizing: 'border-box',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        width: '100%',
        minHeight: 'min(420px, 100%)',
        height: '100%',
        padding: 24,
        background: '#f5f7fa',
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: 800,
        }}
      >
        <Result
          status={login ? 'info' : '403'}
          icon={
            <span
              aria-hidden="true"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                width: 76,
                height: 76,
                borderRadius: '50%',
                background: '#eff6ff',
                color: '#1677ff',
              }}
            >
              <Icon style={{ fontSize: 34 }} />
            </span>
          }
          title={accessFeedbackText(login ? 'loginTitle' : 'forbiddenTitle')}
          subTitle={
            login
              ? accessFeedbackText('loginDescription')
              : pageName
                ? accessFeedbackText('forbiddenPageDescription', { pageName })
                : accessFeedbackText('forbiddenDescription')
          }
          extra={
            <Space wrap>
              <Button onClick={back}>{accessFeedbackText('back')}</Button>
              {login && onLogin ? (
                <Button type="primary" onClick={onLogin}>
                  {accessFeedbackText('login')}
                </Button>
              ) : null}
            </Space>
          }
        />
      </div>
    </section>
  );
}
