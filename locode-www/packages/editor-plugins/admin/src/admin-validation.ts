import { adminText } from './i18n';
import type { AdminValidationRuleConfig, AdminValidationRuleName } from './types';

const ADMIN_VALIDATION_RULES: Record<AdminValidationRuleName, AdminValidationRuleConfig> = {
  primary: {
    rule: /^[a-zA-Z0-9_-]+$/,
    get message() {
      return adminText('useOnlyLettersAndDigits');
    },
  },
  english: {
    rule: /^[a-zA-Z_-]+$/,
    get message() {
      return adminText('useOnlyEnglishLetters');
    },
  },
  chinese: {
    rule: /^[\u4E00-\u9FA5]+$/,
    get message() {
      return adminText('enterChineseCharacters');
    },
  },
  loginName: {
    rule: /^[a-zA-Z][^\s@\u4e00-\u9fa5]*$/,
    get message() {
      return adminText('startWithALetterDoNotUseSpacesOrChineseCharacters');
    },
    get text() {
      return adminText('loginName');
    },
  },
  password: {
    rule: /^(?=.*\d)(?=.*[a-z])(?=.*[A-Z])(?=.*[!@#$%^&*()\-_=+[\]{};:'",.<>?/\\|~]).{8,}$/,
    get message() {
      return adminText(
        'useAtLeast8CharactersIncludingDigitsUppercaseAndLowercaseLettersAndSpecialCharacters',
      );
    },
    get text() {
      return adminText('password');
    },
  },
  email: {
    rule: /^\w+([-.+]\w+)*@\w+([-.]\w+)*\.\w+([-.]\w+)*$/,
    get message() {
      return adminText('enterAValidEmailAddress');
    },
    get text() {
      return adminText('emailAddress');
    },
  },
  phone: {
    rule: /^(13[0-9]|14[57]|15[0-35-9]|17[0-35-9]|18[0-9])\d{8}$/,
    get message() {
      return adminText('enterAValidPhoneNumber');
    },
    get text() {
      return adminText('phoneNumber');
    },
  },
  globe: {
    rule: /^(?:([A-Za-z]+):)?(\/{0,3})([0-9.\-A-Za-z]+)(?::(\d+))?(?:\/([^?#]*))?(?:\?([^#]*))?(?:#(.*))?$/,
    get message() {
      return adminText('enterAValidUrl');
    },
  },
  card: {
    rule: /^[1-9]\d{5}(18|19|([23]\d))\d{2}((0[1-9])|(10|11|12))(([0-2][1-9])|10|20|30|31)\d{3}[0-9Xx]$/,
    get message() {
      return adminText('enterAValidNationalIdNumber');
    },
  },
};

export function validateAdminRule(
  type: AdminValidationRuleName,
  value: unknown,
  label?: string,
): Promise<true> {
  const rule = ADMIN_VALIDATION_RULES[type];
  const text = String(value ?? '').trim();
  if (!text) {
    return Promise.resolve(true);
  }
  return rule.rule.test(text)
    ? Promise.resolve(true)
    : Promise.reject(new Error(label ? `${label}${rule.message}` : rule.message));
}
