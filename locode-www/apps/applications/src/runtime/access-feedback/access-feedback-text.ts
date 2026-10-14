import { i18n, registerTranslationNamespace } from '@shenbi/i18n';

const resources = {
  'zh-CN': {
    forbiddenTitle: '暂时无法访问此页面',
    forbiddenDescription:
      '当前账号暂无此功能的访问权限。请联系管理员开通权限，或使用已授权的账号访问。',
    forbiddenPageDescription:
      '当前账号暂无“{{pageName}}”的访问权限。请联系管理员开通权限，或使用已授权的账号访问。',
    loginTitle: '登录状态已失效',
    loginDescription: '请重新登录后再访问此功能。',
    operationForbidden: '当前账号暂无执行此操作的权限，请联系管理员。',
    operationLogin: '登录状态已失效，请重新登录后再执行此操作。',
    back: '返回上一页',
    login: '重新登录',
  },
  'en-US': {
    forbiddenTitle: 'Access unavailable',
    forbiddenDescription:
      'Your account cannot access this feature. Contact an administrator to check your permissions.',
    forbiddenPageDescription:
      'Your account cannot access “{{pageName}}”. Contact an administrator to check your permissions.',
    loginTitle: 'Your session has expired',
    loginDescription: 'Sign in again to access this feature.',
    operationForbidden: 'Your account cannot perform this action. Contact an administrator.',
    operationLogin: 'Your session has expired. Sign in again to perform this action.',
    back: 'Go back',
    login: 'Sign in again',
  },
};

registerTranslationNamespace('runtimeAccessFeedback', resources);

export function accessFeedbackText(
  key: keyof (typeof resources)['zh-CN'],
  values: Record<string, unknown> = {},
): string {
  return String(i18n.t(key, { ns: 'runtimeAccessFeedback', ...values }));
}
