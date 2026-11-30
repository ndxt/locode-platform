import { describe, expect, it } from 'vitest';
import { parseLdapDirectories } from './api';
import { resolveLoginMode } from './login-mode';

describe('enterprise login availability', () => {
  const configured = [{ directoryId: 'enterprise', directoryName: '企业目录' }];

  it('defaults to enterprise login when an enabled directory is available', () => {
    expect(resolveLoginMode(configured)).toBe('ldap');
  });

  it('allows the user to select standard login on the current page', () => {
    expect(resolveLoginMode(configured, 'password')).toBe('password');
  });

  it('uses standard login without directories, including a stale enterprise selection', () => {
    expect(resolveLoginMode([])).toBe('password');
    expect(resolveLoginMode([], 'ldap')).toBe('password');
  });

  it('does not expose enterprise login for disabled, unsupported or invalid directories', () => {
    const unavailable = parseLdapDirectories([
      { directoryId: 'disabled', directoryType: 'LDAP', canLogin: false },
      { directoryId: 'disabled-flag', directoryType: 'LDAP', canLogin: 'F' },
      { directoryId: 'other-protocol', directoryType: 'OIDC', canLogin: true },
      { directoryName: 'missing identity', directoryType: 'LDAP' },
    ]);
    expect(unavailable).toEqual([]);
    expect(resolveLoginMode(unavailable)).toBe('password');
  });
});
