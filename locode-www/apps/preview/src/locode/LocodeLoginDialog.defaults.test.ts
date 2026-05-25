import { describe, expect, it } from 'vitest';
import { normalizeLocodeLoginMode } from './LocodeLoginDialog';

describe('LocodeLoginDialog defaults', () => {
  it('无缓存登录方式时默认企业登录', () => {
    expect(normalizeLocodeLoginMode(undefined)).toBe('ldap');
  });

  it('缓存明确为个人登录时继续恢复个人登录', () => {
    expect(normalizeLocodeLoginMode('password')).toBe('password');
  });
});
